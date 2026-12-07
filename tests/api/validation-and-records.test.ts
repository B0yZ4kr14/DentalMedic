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

vi.mock('@/lib/services/sms.service', () => ({
  smsService: { sendBulkSMS: vi.fn() },
}))

// ── Imports (after mocks) ────────────────────────────────────────────────────

import { POST as holidaysPOST } from '@/app/api/settings/holidays/route'
import { POST as attendancePOST } from '@/app/api/staff/attendance/route'
import { POST as bulkSMSPOST } from '@/app/api/communications/sms/bulk/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { smsService } from '@/lib/services/sms.service'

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
// 1. A body that does not fit the schema is the caller's mistake
// ═════════════════════════════════════════════════════════════════════════════

describe('validation errors answer 400, not 500', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
  })

  it('answers 400 when a holiday does not fit the schema', async () => {
    const res = await holidaysPOST(
      makeReq('/api/settings/holidays', 'POST', { name: 'Feriado', date: '2026-12-25' })
    )
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(prisma.holiday.create).not.toHaveBeenCalled()
    expect(body.details).toBeTruthy()
  })

  it('answers 400 when a holiday is missing its name', async () => {
    const res = await holidaysPOST(
      makeReq('/api/settings/holidays', 'POST', { date: '2026-12-25T00:00:00.000Z' })
    )

    expect(res.status).toBe(400)
    expect(prisma.holiday.create).not.toHaveBeenCalled()
  })

  it('still creates the holiday when the body is valid', async () => {
    vi.mocked(prisma.holiday.create).mockResolvedValue({ id: 'h2' } as any)

    const res = await holidaysPOST(
      makeReq('/api/settings/holidays', 'POST', {
        name: 'Feriado',
        date: '2026-12-25T00:00:00.000Z',
      })
    )

    expect(res.status).toBe(200)
    expect(prisma.holiday.create).toHaveBeenCalled()
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// 2. The attendance clock times
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/staff/attendance', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.staff.findFirst).mockResolvedValue({ id: 's1' } as any)
    vi.mocked(prisma.attendance.findUnique).mockResolvedValue(null)
    vi.mocked(prisma.attendance.create).mockResolvedValue({ id: 'a1' } as any)
  })

  it('returns 404 for a staff member of another clinic', async () => {
    vi.mocked(prisma.staff.findFirst).mockResolvedValue(null)

    const res = await attendancePOST(
      makeReq('/api/staff/attendance', 'POST', {
        staffId: 's-other',
        date: '2026-12-06',
        status: 'PRESENT',
      })
    )

    expect(res.status).toBe(404)
    expect(prisma.attendance.create).not.toHaveBeenCalled()
  })

  // A clock time on its own is not a date: the write used to fail deep inside
  // the database layer with a 500 that said nothing about the cause.
  it('returns 400 when the clock time is not a date', async () => {
    const res = await attendancePOST(
      makeReq('/api/staff/attendance', 'POST', {
        staffId: 's1',
        date: '2026-12-06',
        status: 'PRESENT',
        clockIn: '09:00',
      })
    )

    expect(res.status).toBe(400)
    expect(prisma.attendance.create).not.toHaveBeenCalled()
  })

  it('records the attendance with a full date and time', async () => {
    const res = await attendancePOST(
      makeReq('/api/staff/attendance', 'POST', {
        staffId: 's1',
        date: '2026-12-06',
        status: 'PRESENT',
        clockIn: '2026-12-06T09:00:00',
        clockOut: '2026-12-06T17:00:00',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.attendance.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          clockIn: new Date('2026-12-06T09:00:00'),
          clockOut: new Date('2026-12-06T17:00:00'),
        }),
      })
    )
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// 3. A bulk message leaves a record of the campaign
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/communications/sms/bulk', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.bulkCommunication.create).mockResolvedValue({ id: 'c1' } as any)
    vi.mocked(prisma.bulkCommunication.update).mockResolvedValue({} as any)
    // The gateway answers with one result per recipient.
    vi.mocked(smsService.sendBulkSMS).mockImplementation(
      async (recipients: any[]) => recipients.map(() => true) as any
    )
  })

  it('returns 400 when the recipients do not fit the schema', async () => {
    const res = await bulkSMSPOST(
      makeReq('/api/communications/sms/bulk', 'POST', { recipients: [] })
    )
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(prisma.bulkCommunication.create).not.toHaveBeenCalled()
    expect(body.details).toBeTruthy()
  })

  // The campaigns in the communications analysis were always empty: nothing
  // ever recorded that a message had gone out.
  it('records the campaign before sending and closes it afterwards', async () => {
    vi.mocked(smsService.sendBulkSMS).mockImplementation(
      async (recipients: any[]) => recipients.map((_, index: number) => index === 0) as any
    )

    const res = await bulkSMSPOST(
      makeReq('/api/communications/sms/bulk', 'POST', {
        name: 'Campanha de teste',
        recipients: [
          { phone: '9100000001', message: 'Olá' },
          { phone: '9100000002', message: 'Olá' },
        ],
      })
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.campaignId).toBe('c1')
    expect(prisma.bulkCommunication.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        hospitalId: 'h1',
        name: 'Campanha de teste',
        channel: 'SMS',
        recipientCount: 2,
        status: 'IN_PROGRESS',
      }),
    })
    expect(prisma.bulkCommunication.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: expect.objectContaining({
        sentCount: 1,
        failedCount: 1,
        status: 'FAILED',
      }),
    })
  })

  it('closes the campaign as completed when every message goes out', async () => {
    await bulkSMSPOST(
      makeReq('/api/communications/sms/bulk', 'POST', {
        recipients: [{ phone: '9100000001', message: 'Olá' }],
      })
    )

    expect(prisma.bulkCommunication.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: expect.objectContaining({ sentCount: 1, failedCount: 0, status: 'COMPLETED' }),
    })
  })
})
