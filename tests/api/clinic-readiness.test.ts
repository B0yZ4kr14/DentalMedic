// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))

vi.mock('@/lib/api-helpers', () => ({
  requireAuthAndRole: vi.fn(),
}))

// ── Imports (after mocks) ────────────────────────────────────────────────────

import { GET as doctorsGET } from '@/app/api/staff/doctors/route'
import { POST as chartPOST } from '@/app/api/dental-chart/route'
import { POST as prescriptionPOST } from '@/app/api/prescriptions/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'

// ── Helpers ──────────────────────────────────────────────────────────────────

function mockAuth(overrides: Record<string, unknown> = {}) {
  const user = { id: 'u1', name: 'Admin', role: 'ADMIN' }
  const defaults = {
    error: null,
    user,
    session: { user },
    hospitalId: 'h1',
  }
  vi.mocked(requireAuthAndRole).mockResolvedValue({ ...defaults, ...overrides } as any)
}

function makeReq(path: string, method = 'GET', body?: any): NextRequest {
  const init: any = { method }
  if (body) {
    init.body = JSON.stringify(body)
    init.headers = { 'Content-Type': 'application/json' }
  }
  return new NextRequest(`http://localhost${path}`, init)
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. A clinic that has no dentist yet still has to be able to book
// ═════════════════════════════════════════════════════════════════════════════

describe('GET /api/staff/doctors', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
  })

  it('lists the doctors of the clinic', async () => {
    vi.mocked(prisma.staff.findMany).mockResolvedValue([
      { id: 's1', firstName: 'Carla', lastName: 'Teste' },
    ] as any)

    const res = await doctorsGET(makeReq('/api/staff/doctors'))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.doctors).toHaveLength(1)
    expect(body.fallback).toBeUndefined()
  })

  // A clinic that registered today has an administrator and nothing else.
  // The list was empty, and the appointment form, the queue and the
  // treatment editor had nobody to choose: the clinic could not work.
  it('falls back to the staff of the clinic when there is no dentist', async () => {
    vi.mocked(prisma.staff.findMany)
      .mockResolvedValueOnce([] as any)
      .mockResolvedValueOnce([{ id: 's1', firstName: 'Admin', lastName: 'Funcional' }] as any)

    const res = await doctorsGET(makeReq('/api/staff/doctors'))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.doctors).toHaveLength(1)
    expect(body.doctors[0].id).toBe('s1')
    expect(body.fallback).toBe(true)
  })

  it('does not reach for the staff of another clinic', async () => {
    vi.mocked(prisma.staff.findMany).mockResolvedValue([] as any)

    await doctorsGET(makeReq('/api/staff/doctors'))

    expect(prisma.staff.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ hospitalId: 'h1' }),
      })
    )
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// 2. The tooth number arrives as text from most clients
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/dental-chart', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'p1' } as any)
    vi.mocked(prisma.dentalChartEntry.create).mockResolvedValue({ id: 'e1' } as any)
  })

  it('accepts the tooth number as text', async () => {
    const res = await chartPOST(
      makeReq('/api/dental-chart', 'POST', {
        patientId: 'p1',
        toothNumber: '16',
        condition: 'CARIES',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.dentalChartEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ toothNumber: 16 }),
      })
    )
  })

  it('accepts the tooth number as a number', async () => {
    const res = await chartPOST(
      makeReq('/api/dental-chart', 'POST', {
        patientId: 'p1',
        toothNumber: 16,
        condition: 'CARIES',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.dentalChartEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ toothNumber: 16 }),
      })
    )
  })

  it('rejects a tooth that does not exist', async () => {
    const res = await chartPOST(
      makeReq('/api/dental-chart', 'POST', {
        patientId: 'p1',
        toothNumber: '99',
        condition: 'CARIES',
      })
    )

    expect(res.status).toBe(400)
    expect(prisma.dentalChartEntry.create).not.toHaveBeenCalled()
  })

  it('rejects a tooth number that is not a number', async () => {
    const res = await chartPOST(
      makeReq('/api/dental-chart', 'POST', {
        patientId: 'p1',
        toothNumber: 'sixteen',
        condition: 'CARIES',
      })
    )

    expect(res.status).toBe(400)
    expect(prisma.dentalChartEntry.create).not.toHaveBeenCalled()
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// 3. A prescription line without the name of the medicine
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/prescriptions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth({
      user: { id: 'u1', name: 'Doctor', role: 'DOCTOR' },
      session: { user: { id: 'u1', name: 'Doctor', role: 'DOCTOR' } },
    })
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'p1' } as any)
    vi.mocked(prisma.staff.findFirst).mockResolvedValue({ id: 's1' } as any)
    vi.mocked(prisma.prescription.findFirst).mockResolvedValue(null as any)
    vi.mocked(prisma.prescription.create).mockResolvedValue({ id: 'rx1' } as any)
    vi.mocked(prisma.medication.findMany).mockResolvedValue([
      { id: 'm1', name: 'Paracetamol', strength: '500mg', form: 'TABLET' },
    ] as any)
  })

  // A client that names the medicine by its id alone used to fail the whole
  // prescription with a 500.
  it('takes the name of the medicine from the catalogue', async () => {
    const res = await prescriptionPOST(
      makeReq('/api/prescriptions', 'POST', {
        patientId: 'p1',
        diagnosis: 'Cárie',
        medications: [
          { medicationId: 'm1', dosage: '1 comprimido', frequency: '8h', duration: '3d' },
        ],
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.prescription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          medications: {
            create: [
              expect.objectContaining({
                medicationId: 'm1',
                medicationName: 'Paracetamol 500mg TABLET',
              }),
            ],
          },
        }),
      })
    )
  })

  it('keeps the name the client sent', async () => {
    const res = await prescriptionPOST(
      makeReq('/api/prescriptions', 'POST', {
        patientId: 'p1',
        medications: [
          { medicationName: 'Paracetamol 500', dosage: '1', frequency: '8h', duration: '3d' },
        ],
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.prescription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          medications: { create: [expect.objectContaining({ medicationName: 'Paracetamol 500' })] },
        }),
      })
    )
  })

  it('refuses a line with no name at all', async () => {
    const res = await prescriptionPOST(
      makeReq('/api/prescriptions', 'POST', {
        patientId: 'p1',
        medications: [{ dosage: '1', frequency: '8h', duration: '3d' }],
      })
    )

    expect(res.status).toBe(400)
    expect(prisma.prescription.create).not.toHaveBeenCalled()
  })
})
