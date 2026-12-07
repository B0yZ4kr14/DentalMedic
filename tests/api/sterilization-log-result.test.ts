// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))

vi.mock('@/lib/api-helpers', () => ({
  requireAuthAndRole: vi.fn(),
}))

// ── Imports (after mocks) ────────────────────────────────────────────────────

import { POST as logsPOST } from '@/app/api/sterilization/logs/route'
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
// The result of a sterilization cycle is an enumeration
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/sterilization/logs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.instrument.findFirst).mockResolvedValue({
      id: 'i1',
      sterilizationCycleCount: 2,
    } as any)
    vi.mocked(prisma.sterilizationLog.create).mockResolvedValue({ id: 'l1' } as any)
    vi.mocked(prisma.instrument.update).mockResolvedValue({} as any)
    vi.mocked(prisma.$transaction).mockImplementation((value: any) =>
      Array.isArray(value) ? Promise.all(value) : value({})
    )
  })

  it('records the cycle with a known result', async () => {
    const res = await logsPOST(
      makeReq('/api/sterilization/logs', 'POST', {
        instrumentId: 'i1',
        method: 'AUTOCLAVE',
        startedAt: '2026-12-07T09:00:00.000Z',
        result: 'PASS',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.sterilizationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ result: 'PASS', cycleNumber: 3 }),
      })
    )
  })

  // A result that is not one of the known ones used to reach the database
  // as it came and failed the whole write with a 500.
  it('refuses a result that is not one of the known ones', async () => {
    const res = await logsPOST(
      makeReq('/api/sterilization/logs', 'POST', {
        instrumentId: 'i1',
        method: 'AUTOCLAVE',
        startedAt: '2026-12-07T09:00:00.000Z',
        result: 'PASSED',
      })
    )
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(prisma.sterilizationLog.create).not.toHaveBeenCalled()
    expect(body.error).toContain('PASS')
  })

  it('records the cycle without a result', async () => {
    const res = await logsPOST(
      makeReq('/api/sterilization/logs', 'POST', {
        instrumentId: 'i1',
        method: 'AUTOCLAVE',
        startedAt: '2026-12-07T09:00:00.000Z',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.sterilizationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ result: 'PASS' }),
      })
    )
  })

  it('returns 404 for an instrument of another clinic', async () => {
    vi.mocked(prisma.instrument.findFirst).mockResolvedValue(null)

    const res = await logsPOST(
      makeReq('/api/sterilization/logs', 'POST', {
        instrumentId: 'i-other',
        method: 'AUTOCLAVE',
        startedAt: '2026-12-07T09:00:00.000Z',
      })
    )

    expect(res.status).toBe(404)
    expect(prisma.sterilizationLog.create).not.toHaveBeenCalled()
  })
})
