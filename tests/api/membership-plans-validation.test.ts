// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import prisma from '@/tests/__mocks__/prisma'

const mockAuth = vi.hoisted(() => ({
  requireAuthAndRole: vi.fn(),
}))

vi.mock('@/lib/api-helpers', () => mockAuth)
vi.mock('@/lib/prisma', () => ({ prisma, default: prisma }))

const { POST } = await import('@/app/api/memberships/plans/route')
const { PUT } = await import('@/app/api/memberships/plans/[id]/route')

function makeReq(method: string, body: any, path = '/api/memberships/plans') {
  return new Request(`http://localhost${path}`, {
    method,
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  }) as any
}

const PLAN = { name: 'Plano', price: 999, duration: 12 }

describe('The benefits of a membership plan', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth.requireAuthAndRole.mockResolvedValue({
      error: null,
      hospitalId: 'h1',
      session: { user: { id: 'u1', role: 'ADMIN' } },
    })
    ;(prisma.membershipPlan.create as any).mockResolvedValue({ id: 'mp1' })
    ;(prisma.membershipPlan.updateMany as any).mockResolvedValue({ count: 1 })
  })

  // The interface maps over the benefits, so a JSON text instead of a list is
  // refused at the door rather than stored and met with a broken page.
  it('refuses benefits that are a JSON text instead of a list', async () => {
    const res = await POST(makeReq('POST', { ...PLAN, benefits: '["Limpeza grátis"]' }))

    expect(res.status).toBe(400)
    expect(prisma.membershipPlan.create).not.toHaveBeenCalled()
  })

  it('refuses a benefit that is not an object with a description', async () => {
    const res = await POST(makeReq('POST', { ...PLAN, benefits: ['Limpeza grátis'] }))

    expect(res.status).toBe(400)
    expect(prisma.membershipPlan.create).not.toHaveBeenCalled()
  })

  it('accepts a list of benefits', async () => {
    const res = await POST(
      makeReq('POST', {
        ...PLAN,
        benefits: [{ description: 'Limpeza grátis', discountPercent: 10 }],
      })
    )

    expect(res.status).toBe(201)
  })

  it('refuses the same on an update', async () => {
    const res = await PUT(
      makeReq('PUT', { benefits: '["Limpeza grátis"]' }, '/api/memberships/plans/mp1'),
      {
        params: Promise.resolve({ id: 'mp1' }),
      } as any
    )

    expect(res.status).toBe(400)
    expect(prisma.membershipPlan.updateMany).not.toHaveBeenCalled()
  })
})
