// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))

vi.mock('bcryptjs', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('$2a$10$hashedpassword'),
  },
}))

vi.mock('@/lib/api-helpers', () => ({
  generateUniqueSlug: vi.fn().mockResolvedValue('test-dental-clinic'),
  PLAN_LIMITS: {
    FREE: { patientLimit: 100, staffLimit: 5, storageLimitMb: 500 },
    PROFESSIONAL: { patientLimit: 1000, staffLimit: 25, storageLimitMb: 5000 },
    SELF_HOSTED: { patientLimit: -1, staffLimit: -1, storageLimitMb: -1 },
  },
}))

// ── Imports (after mocks) ────────────────────────────────────────────────────

import { POST as signupPOST } from '@/app/api/public/signup/route'
import { prisma } from '@/lib/prisma'
import { _resetRateLimits } from '@/lib/rate-limit'

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeReq(path: string, method = 'POST', body?: any): Request {
  const url = `http://localhost${path}`
  const init: any = { method }
  if (body) {
    init.body = JSON.stringify(body)
    init.headers = { 'Content-Type': 'application/json' }
  }
  return new Request(url, init)
}

const validSignup = {
  hospitalName: 'Test Dental Clinic',
  adminName: 'John Doe',
  email: 'admin@testdental.com',
  phone: '9876543210',
  password: 'secureP@ss123',
}

// ═════════════════════════════════════════════════════════════════════════════
// POST /api/public/signup
//
// There is no verification e-mail: this installation authenticates locally,
// so the clinic is ready the moment the route answers.
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/public/signup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // The route throttles by client address; start each test with a clean
    // window so the tests don't count against each other.
    _resetRateLimits()
  })

  it('returns 400 for validation errors', async () => {
    const res = await signupPOST(
      makeReq('/api/public/signup', 'POST', {
        hospitalName: 'A', // too short
        adminName: '',
        email: 'invalid',
        phone: '123',
        password: 'short',
      })
    )
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toBe('Validation failed')
    expect(body.details).toBeDefined()
  })

  it('returns 400 for missing fields', async () => {
    const res = await signupPOST(
      makeReq('/api/public/signup', 'POST', {
        hospitalName: 'Test',
      })
    )
    expect(res.status).toBe(400)
  })

  it('returns 409 when email already exists', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'u1',
      email: 'admin@testdental.com',
    } as any)

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(409)
    expect(body.error).toContain('already exists')
  })

  it('creates hospital, user, and staff in transaction', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)

    const mockTx = {
      hospital: {
        create: vi.fn().mockResolvedValue({ id: 'h1', slug: 'test-dental-clinic' }),
      },
      user: {
        create: vi.fn().mockResolvedValue({ id: 'u1', email: 'admin@testdental.com' }),
      },
      baAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
    }
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(mockTx as any))

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.hospitalId).toBe('h1')
    // Ready to use: the page signs the new administrator in.
    expect(body.signedIn).toBe(true)

    // Self-hosted clinics are created unlimited (no 3-staff / 100-patient cap)
    expect(mockTx.hospital.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Test Dental Clinic',
          plan: 'SELF_HOSTED',
          patientLimit: -1,
          staffLimit: -1,
          storageLimitMb: -1,
          isActive: true,
        }),
      })
    )

    // Verify user created with ADMIN role and staff record
    expect(mockTx.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'admin@testdental.com',
          role: 'ADMIN',
          isHospitalAdmin: true,
          staff: {
            create: expect.objectContaining({
              employeeId: 'EMP001',
              firstName: 'John',
            }),
          },
        }),
      })
    )

    // Better Auth web sign-in reads the credential BaAccount, so the new admin
    // gets one with the same hash as User.password, in the same transaction.
    expect(mockTx.baAccount.create).toHaveBeenCalledWith({
      data: {
        id: 'bacred_u1',
        accountId: 'u1',
        providerId: 'credential',
        userId: 'u1',
        password: '$2a$10$hashedpassword',
      },
    })
  })

  it('never asks for an e-mail to be sent', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)

    const mockTx = {
      hospital: { create: vi.fn().mockResolvedValue({ id: 'h1' }) },
      user: { create: vi.fn().mockResolvedValue({ id: 'u1' }) },
      baAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
    }
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(mockTx as any))

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    // No verification token is written and no e-mail is sent: the address is
    // only a login identifier.
    const hospitalData = mockTx.hospital.create.mock.calls[0][0].data
    expect(hospitalData.emailVerificationToken).toBeUndefined()
    expect(hospitalData.emailVerificationExpiry).toBeUndefined()
    expect(body.emailSent).toBeUndefined()
  })

  it('returns 500 on unexpected error', async () => {
    vi.mocked(prisma.user.findUnique).mockRejectedValue(new Error('DB down'))

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    const body = await res.json()

    expect(res.status).toBe(500)
    expect(body.error).toContain('error occurred during signup')
  })

  // Creating a clinic is public, so it is throttled: every call writes a
  // hospital, a user, a staff member and a credential, and hashes a password.
  it('refuses a flood of sign-ups from the same address', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)

    const mockTx = {
      hospital: { create: vi.fn().mockResolvedValue({ id: 'h1' }) },
      user: { create: vi.fn().mockResolvedValue({ id: 'u1' }) },
      baAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
    }
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(mockTx as any))

    let last = null
    for (let i = 0; i < 32; i++) {
      last = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    }

    expect(last?.status).toBe(429)
    expect(last?.headers.get('Retry-After')).toBeTruthy()
  })

  it('lets a sign-up through inside the limit', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)

    const mockTx = {
      hospital: { create: vi.fn().mockResolvedValue({ id: 'h1' }) },
      user: { create: vi.fn().mockResolvedValue({ id: 'u1' }) },
      baAccount: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
    }
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(mockTx as any))

    const res = await signupPOST(makeReq('/api/public/signup', 'POST', validSignup))
    expect(res.status).toBe(200)
  })
})
