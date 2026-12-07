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

function makeReq(path: string, method = 'GET', body?: any): NextRequest {
  const init: any = { method }
  if (body) {
    init.body = JSON.stringify(body)
    init.headers = { 'Content-Type': 'application/json' }
  }
  return new NextRequest(`http://localhost${path}`, init)
}

// ═════════════════════════════════════════════════════════════════════════════
// The referral code belongs to a clinic
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/patients with a referral code', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.hospital.findUnique).mockResolvedValue({ patientLimit: -1 } as any)
    vi.mocked(prisma.patient.count).mockResolvedValue(1)
    vi.mocked(prisma.patient.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.patient.create).mockResolvedValue({ id: 'p1' } as any)
    vi.mocked(prisma.referral.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.referral.update).mockResolvedValue({
      id: 'r1',
      referralCode: 'REF-A3B2K9',
      status: 'CONVERTED',
    } as any)
  })

  // The code is unique to the whole installation, so the lookup is filtered
  // by the clinic: a code of another clinic is not this clinic's indication.
  it('looks the indication up inside the clinic', async () => {
    vi.mocked(prisma.referral.findFirst).mockResolvedValue({
      id: 'r1',
      referralCode: 'REF-A3B2K9',
      status: 'PENDING',
      referredPatientId: null,
    } as any)

    const res = await patientsPOST(
      makeReq('/api/patients', 'POST', {
        firstName: 'Ana',
        lastName: 'Ficticia',
        phone: '9100000002',
        referralCode: 'REF-A3B2K9',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.referral.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ referralCode: 'REF-A3B2K9', hospitalId: 'h1' }),
      })
    )
  })

  it('converts the indication when the referred person becomes a patient', async () => {
    vi.mocked(prisma.referral.findFirst).mockResolvedValue({
      id: 'r1',
      referralCode: 'REF-A3B2K9',
      status: 'PENDING',
      referredPatientId: null,
    } as any)

    const res = await patientsPOST(
      makeReq('/api/patients', 'POST', {
        firstName: 'Ana',
        lastName: 'Ficticia',
        phone: '9100000002',
        referralCode: 'REF-A3B2K9',
      })
    )
    const body = await res.json()

    expect(prisma.referral.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'r1' },
        data: expect.objectContaining({ referredPatientId: 'p1', status: 'CONVERTED' }),
      })
    )
    expect(body.referral).toEqual(
      expect.objectContaining({ referralCode: 'REF-A3B2K9', status: 'CONVERTED' })
    )
  })

  // A code that is not this clinic's indication is not consumed, and the
  // patient is registered all the same.
  it('does not touch an indication that is not this clinic’s', async () => {
    const res = await patientsPOST(
      makeReq('/api/patients', 'POST', {
        firstName: 'Ana',
        lastName: 'Ficticia',
        phone: '9100000002',
        referralCode: 'REF-OTHERCLINIC',
      })
    )
    const body = await res.json()

    expect(res.status).toBe(201)
    expect(prisma.patient.create).toHaveBeenCalled()
    expect(prisma.referral.update).not.toHaveBeenCalled()
    expect(body.referral).toBeNull()
  })

  it('registers the patient without touching any indication when there is no code', async () => {
    const res = await patientsPOST(
      makeReq('/api/patients', 'POST', {
        firstName: 'Ana',
        lastName: 'Ficticia',
        phone: '9100000002',
      })
    )
    const body = await res.json()

    expect(res.status).toBe(201)
    expect(prisma.referral.findFirst).not.toHaveBeenCalled()
    expect(prisma.referral.update).not.toHaveBeenCalled()
    expect(body.referral).toBeNull()
  })
})
