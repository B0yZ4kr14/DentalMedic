// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))
vi.mock('@/lib/api-helpers', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api-helpers')>('@/lib/api-helpers')
  return {
    ...actual,
    requireAuthAndRole: vi.fn(),
  }
})

// ── Imports (after mocks) ────────────────────────────────────────────────────

import { POST as patientsPOST } from '@/app/api/patients/route'
import { PUT as patientPUT } from '@/app/api/patients/[id]/route'
import {
  GET as preferencesGET,
  PUT as preferencesPUT,
} from '@/app/api/patients/[id]/communication-preferences/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'

// ── Helpers ──────────────────────────────────────────────────────────────────

function mockAuth(overrides: Record<string, unknown> = {}) {
  const defaults = {
    error: null,
    user: { id: 'u1', name: 'Admin', role: 'ADMIN' },
    hospitalId: 'h1',
  }
  vi.mocked(requireAuthAndRole).mockResolvedValue({ ...defaults, ...overrides } as any)
}

function mockAuthError() {
  vi.mocked(requireAuthAndRole).mockResolvedValue({
    error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
  } as any)
}

function makeReq(path: string, method = 'GET', body?: any): NextRequest {
  const init: any = { method }
  if (body) {
    init.body = JSON.stringify(body)
    init.headers = { 'Content-Type': 'application/json' }
  }
  return new NextRequest(`http://localhost${path}`, init)
}

const params = (id: string) => ({ params: Promise.resolve({ id }) })

// ═════════════════════════════════════════════════════════════════════════════
// 1. The medical history of a patient
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/patients — medical history', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    // The patient limit is checked before the creation: the clinic is
    // self-hosted, so it is unlimited.
    vi.mocked(prisma.hospital.findUnique).mockResolvedValue({ patientLimit: -1 } as any)
    vi.mocked(prisma.patient.count).mockResolvedValue(1)
    vi.mocked(prisma.patient.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.patient.create).mockResolvedValue({ id: 'p1' } as any)
  })

  it('creates the patient with the clinical facts as a record', async () => {
    const res = await patientsPOST(
      makeReq('/api/patients', 'POST', {
        firstName: 'Ana',
        lastName: 'Ficticia',
        phone: '9100000002',
        medicalHistory: {
          hasAllergies: true,
          drugAllergies: 'Penicillin',
          hasDiabetes: true,
          diabetesType: 'Type 2',
          currentMedications: 'Metformin',
        },
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.patient.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          medicalHistory: {
            create: expect.objectContaining({
              hasAllergies: true,
              drugAllergies: 'Penicillin',
              hasDiabetes: true,
              currentMedications: 'Metformin',
            }),
          },
        }),
      })
    )
  })

  // The record used to be handed to the database as it came, so a plain text
  // (what a form with one box sends) failed the whole creation with a 500.
  it('accepts the history as plain text and keeps it as notes', async () => {
    const res = await patientsPOST(
      makeReq('/api/patients', 'POST', {
        firstName: 'Ana',
        lastName: 'Ficticia',
        phone: '9100000002',
        medicalHistory: 'No known allergies',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.patient.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          medicalHistory: {
            create: expect.objectContaining({ additionalNotes: 'No known allergies' }),
          },
        }),
      })
    )
  })

  it('rejects a history that is not valid, without touching the database', async () => {
    const res = await patientsPOST(
      makeReq('/api/patients', 'POST', {
        firstName: 'Ana',
        lastName: 'Ficticia',
        phone: '9100000002',
        medicalHistory: { hasDiabetes: 'yes please' },
      })
    )
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(prisma.patient.create).not.toHaveBeenCalled()
    expect(body.error).toBeTruthy()
  })

  it('leaves the record alone when no history is sent', async () => {
    const res = await patientsPOST(
      makeReq('/api/patients', 'POST', {
        firstName: 'Ana',
        lastName: 'Ficticia',
        phone: '9100000002',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.patient.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ medicalHistory: undefined }),
      })
    )
  })
})

describe('PUT /api/patients/[id] — medical history', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'p1' } as any)
    vi.mocked(prisma.patient.update).mockResolvedValue({ id: 'p1' } as any)
    vi.mocked(prisma.patient.findUnique).mockResolvedValue({ id: 'p1' } as any)
    vi.mocked(prisma.medicalHistory.upsert).mockResolvedValue({} as any)
  })

  it('returns 404 for a patient of another clinic', async () => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue(null)

    const res = await patientPUT(
      makeReq('/api/patients/p1', 'PUT', { medicalHistory: { hasAllergies: true } }),
      params('p1')
    )

    expect(res.status).toBe(404)
    expect(prisma.medicalHistory.upsert).not.toHaveBeenCalled()
  })

  // The record could only be created through a path that failed, so the facts
  // could never be corrected once written.
  it('writes the clinical facts of the patient', async () => {
    const res = await patientPUT(
      makeReq('/api/patients/p1', 'PUT', {
        medicalHistory: {
          hasAllergies: true,
          drugAllergies: 'Latex',
          hasBleedingDisorder: true,
        },
      }),
      params('p1')
    )

    expect(res.status).toBe(200)
    expect(prisma.medicalHistory.upsert).toHaveBeenCalledWith({
      where: { patientId: 'p1' },
      create: expect.objectContaining({
        patientId: 'p1',
        hasAllergies: true,
        drugAllergies: 'Latex',
        hasBleedingDisorder: true,
      }),
      update: expect.objectContaining({ drugAllergies: 'Latex' }),
    })
  })

  it('does not touch the record when no history is sent', async () => {
    const res = await patientPUT(
      makeReq('/api/patients/p1', 'PUT', { firstName: 'Ana' }),
      params('p1')
    )

    expect(res.status).toBe(200)
    expect(prisma.medicalHistory.upsert).not.toHaveBeenCalled()
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// 2. The communication preferences of a patient
// ═════════════════════════════════════════════════════════════════════════════

describe('/api/patients/[id]/communication-preferences', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'p1' } as any)
  })

  it('returns 401 when unauthenticated', async () => {
    mockAuthError()

    const res = await preferencesGET(
      makeReq('/api/patients/p1/communication-preferences'),
      params('p1')
    )
    expect(res.status).toBe(401)
  })

  it('returns 404 for a patient of another clinic', async () => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue(null)

    const res = await preferencesGET(
      makeReq('/api/patients/p1/communication-preferences'),
      params('p1')
    )
    expect(res.status).toBe(404)
  })

  it('answers the defaults when the patient has no record', async () => {
    vi.mocked(prisma.patientCommunicationPreference.findUnique).mockResolvedValue(null)

    const res = await preferencesGET(
      makeReq('/api/patients/p1/communication-preferences'),
      params('p1')
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.preferences.smsEnabled).toBe(true)
    expect(body.preferences.dndRegistered).toBe(false)
    expect(body.preferences.stored).toBe(false)
  })

  it('answers the stored preferences', async () => {
    vi.mocked(prisma.patientCommunicationPreference.findUnique).mockResolvedValue({
      patientId: 'p1',
      smsEnabled: false,
      emailEnabled: true,
      dndRegistered: true,
      preferredChannel: 'EMAIL',
    } as any)

    const res = await preferencesGET(
      makeReq('/api/patients/p1/communication-preferences'),
      params('p1')
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.preferences.smsEnabled).toBe(false)
    expect(body.preferences.dndRegistered).toBe(true)
  })

  it('stores the preferences of the patient', async () => {
    vi.mocked(prisma.patientCommunicationPreference.upsert).mockResolvedValue({} as any)

    const res = await preferencesPUT(
      makeReq('/api/patients/p1/communication-preferences', 'PUT', {
        smsEnabled: false,
        dndRegistered: true,
        preferredChannel: 'EMAIL',
      }),
      params('p1')
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(prisma.patientCommunicationPreference.upsert).toHaveBeenCalledWith({
      where: { patientId: 'p1' },
      create: expect.objectContaining({ patientId: 'p1', smsEnabled: false, dndRegistered: true }),
      update: expect.objectContaining({ smsEnabled: false, dndRegistered: true }),
    })
  })

  it('rejects a preference that is not valid', async () => {
    const res = await preferencesPUT(
      makeReq('/api/patients/p1/communication-preferences', 'PUT', {
        preferredChannel: 'CARRIER_PIGEON',
      }),
      params('p1')
    )

    expect(res.status).toBe(400)
    expect(prisma.patientCommunicationPreference.upsert).not.toHaveBeenCalled()
  })

  it('does not store the preferences of a patient of another clinic', async () => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue(null)

    const res = await preferencesPUT(
      makeReq('/api/patients/p1/communication-preferences', 'PUT', { smsEnabled: false }),
      params('p1')
    )

    expect(res.status).toBe(404)
    expect(prisma.patientCommunicationPreference.upsert).not.toHaveBeenCalled()
  })
})
