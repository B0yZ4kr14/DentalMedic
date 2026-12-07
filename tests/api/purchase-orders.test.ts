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

import { POST as ordersPOST, GET as ordersGET } from '@/app/api/inventory/purchase-orders/route'
import {
  GET as orderGET,
  PUT as orderPUT,
  DELETE as orderDELETE,
} from '@/app/api/inventory/purchase-orders/[id]/route'
import { POST as receivePOST } from '@/app/api/inventory/purchase-orders/[id]/receive/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'

// ── Helpers ──────────────────────────────────────────────────────────────────

function mockAuth(overrides: Record<string, unknown> = {}) {
  const user = { id: 'u1', name: 'Admin', role: 'ADMIN' }
  const defaults = {
    error: null,
    user,
    hospitalId: 'h1',
    session: { user },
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

const params = { params: Promise.resolve({ id: 'po1' }) }

// ═════════════════════════════════════════════════════════════════════════════
// Creating an order
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/inventory/purchase-orders', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.supplier.findFirst).mockResolvedValue({ id: 's1' } as any)
    vi.mocked(prisma.inventoryItem.findFirst).mockResolvedValue({ id: 'i1' } as any)
    vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.purchaseOrder.create).mockResolvedValue({
      id: 'po1',
      orderNumber: 'PO-202612-0001',
      subtotal: 100,
      taxAmount: 0,
      totalAmount: 100,
      items: [],
    } as any)
  })

  it('creates the order with its lines and totals', async () => {
    const res = await ordersPOST(
      makeReq('/api/inventory/purchase-orders', 'POST', {
        supplierId: 's1',
        items: [{ itemId: 'i1', quantity: 10, unitPrice: 10 }],
      })
    )

    expect(res.status).toBe(201)
    const call = vi.mocked(prisma.purchaseOrder.create).mock.calls[0][0] as any
    expect(call.data.hospitalId).toBe('h1')
    expect(call.data.orderNumber).toBe('PO-202612-0001')
    expect(call.data.subtotal).toBe(100)
    expect(call.data.totalAmount).toBe(100)
    expect(call.data.items.create).toEqual([
      expect.objectContaining({ itemId: 'i1', quantity: 10, unitPrice: 10, amount: 100 }),
    ])
  })

  it('refuses an order without a supplier', async () => {
    const res = await ordersPOST(
      makeReq('/api/inventory/purchase-orders', 'POST', {
        items: [{ itemId: 'i1', quantity: 1, unitPrice: 1 }],
      })
    )

    expect(res.status).toBe(400)
    expect(prisma.purchaseOrder.create).not.toHaveBeenCalled()
  })

  it('refuses an order without lines', async () => {
    const res = await ordersPOST(
      makeReq('/api/inventory/purchase-orders', 'POST', { supplierId: 's1', items: [] })
    )

    expect(res.status).toBe(400)
    expect(prisma.purchaseOrder.create).not.toHaveBeenCalled()
  })

  it('refuses a supplier of another clinic', async () => {
    vi.mocked(prisma.supplier.findFirst).mockResolvedValue(null)

    const res = await ordersPOST(
      makeReq('/api/inventory/purchase-orders', 'POST', {
        supplierId: 's1',
        items: [{ itemId: 'i1', quantity: 1, unitPrice: 1 }],
      })
    )

    expect(res.status).toBe(404)
    expect(prisma.purchaseOrder.create).not.toHaveBeenCalled()
  })

  it('refuses an item of another clinic', async () => {
    vi.mocked(prisma.inventoryItem.findFirst).mockResolvedValue(null)

    const res = await ordersPOST(
      makeReq('/api/inventory/purchase-orders', 'POST', {
        supplierId: 's1',
        items: [{ itemId: 'i1', quantity: 1, unitPrice: 1 }],
      })
    )

    expect(res.status).toBe(404)
    expect(prisma.purchaseOrder.create).not.toHaveBeenCalled()
  })

  it('refuses a line without a whole quantity', async () => {
    const res = await ordersPOST(
      makeReq('/api/inventory/purchase-orders', 'POST', {
        supplierId: 's1',
        items: [{ itemId: 'i1', quantity: 1.5, unitPrice: 10 }],
      })
    )

    expect(res.status).toBe(400)
    expect(prisma.purchaseOrder.create).not.toHaveBeenCalled()
  })

  it('refuses someone who is neither administrator nor accountant', async () => {
    const user = { id: 'u2', name: 'Doctor', role: 'DOCTOR' }
    mockAuth({ user, session: { user } })

    const res = await ordersPOST(
      makeReq('/api/inventory/purchase-orders', 'POST', {
        supplierId: 's1',
        items: [{ itemId: 'i1', quantity: 1, unitPrice: 1 }],
      })
    )

    expect(res.status).toBe(403)
    expect(prisma.purchaseOrder.create).not.toHaveBeenCalled()
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// Moving an order along its states
// ═════════════════════════════════════════════════════════════════════════════

describe('PUT /api/inventory/purchase-orders/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
      id: 'po1',
      status: 'DRAFT',
      items: [],
    } as any)
    vi.mocked(prisma.purchaseOrder.update).mockResolvedValue({
      id: 'po1',
      subtotal: 0,
      taxAmount: 0,
      totalAmount: 0,
    } as any)
  })

  it('submits a draft', async () => {
    const res = await orderPUT(
      makeReq('/api/inventory/purchase-orders/po1', 'PUT', { status: 'SUBMITTED' }),
      params
    )

    expect(res.status).toBe(200)
    expect(prisma.purchaseOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'SUBMITTED' }) })
    )
  })

  it('refuses a state the order cannot move to', async () => {
    const res = await orderPUT(
      makeReq('/api/inventory/purchase-orders/po1', 'PUT', { status: 'RECEIVED' }),
      params
    )

    expect(res.status).toBe(400)
    expect(prisma.purchaseOrder.update).not.toHaveBeenCalled()
  })

  it('refuses a state that is not one of the known ones', async () => {
    const res = await orderPUT(
      makeReq('/api/inventory/purchase-orders/po1', 'PUT', { status: 'SHIPPED' }),
      params
    )

    expect(res.status).toBe(400)
    expect(prisma.purchaseOrder.update).not.toHaveBeenCalled()
  })

  it('refuses an order of another clinic', async () => {
    vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue(null)

    const res = await orderPUT(
      makeReq('/api/inventory/purchase-orders/po1', 'PUT', { status: 'SUBMITTED' }),
      params
    )

    expect(res.status).toBe(404)
    expect(prisma.purchaseOrder.update).not.toHaveBeenCalled()
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// Receiving a delivery
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/inventory/purchase-orders/[id]/receive', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
      id: 'po1',
      orderNumber: 'PO-202612-0001',
      supplierId: 's1',
      status: 'ORDERED',
      items: [{ id: 'li1', itemId: 'i1', quantity: 10, receivedQty: 0, unitPrice: 5 }],
    } as any)
    vi.mocked(prisma.inventoryItem.findFirst).mockResolvedValue({
      id: 'i1',
      currentStock: 20,
    } as any)
    vi.mocked(prisma.stockTransaction.create).mockResolvedValue({ id: 'tx1' } as any)
    vi.mocked(prisma.inventoryItem.update).mockResolvedValue({ id: 'i1' } as any)
    vi.mocked(prisma.purchaseOrderItem.update).mockResolvedValue({ id: 'li1' } as any)
    vi.mocked(prisma.purchaseOrder.update).mockResolvedValue({ id: 'po1' } as any)
    vi.mocked(prisma.$transaction).mockImplementation((fn: any) => fn(prisma))
  })

  it('enters the stock and closes the order', async () => {
    const res = await receivePOST(
      makeReq('/api/inventory/purchase-orders/po1/receive', 'POST', {}),
      params
    )

    expect(res.status).toBe(200)
    // The movement says what came in and from where.
    expect(prisma.stockTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          hospitalId: 'h1',
          itemId: 'i1',
          type: 'PURCHASE',
          quantity: 10,
          previousStock: 20,
          newStock: 30,
          supplierId: 's1',
          referenceType: 'PURCHASE_ORDER',
        }),
      })
    )
    expect(prisma.inventoryItem.update).toHaveBeenCalledWith({
      where: { id: 'i1' },
      data: { currentStock: 30 },
    })
    expect(prisma.purchaseOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'po1' },
        data: expect.objectContaining({ status: 'RECEIVED' }),
      })
    )
  })

  it('receives only what was asked for and leaves the order partly received', async () => {
    const res = await receivePOST(
      makeReq('/api/inventory/purchase-orders/po1/receive', 'POST', {
        items: [{ itemId: 'i1', quantity: 4 }],
      }),
      params
    )

    expect(res.status).toBe(200)
    expect(prisma.stockTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ quantity: 4, newStock: 24 }),
      })
    )
    expect(prisma.purchaseOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PARTIALLY_RECEIVED' }),
      })
    )
  })

  it('refuses to receive more than what is missing', async () => {
    const res = await receivePOST(
      makeReq('/api/inventory/purchase-orders/po1/receive', 'POST', {
        items: [{ itemId: 'i1', quantity: 40 }],
      }),
      params
    )

    expect(res.status).toBe(400)
    expect(prisma.stockTransaction.create).not.toHaveBeenCalled()
  })

  it('refuses an order that is not waiting for a delivery', async () => {
    vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
      id: 'po1',
      status: 'DRAFT',
      items: [],
    } as any)

    const res = await receivePOST(
      makeReq('/api/inventory/purchase-orders/po1/receive', 'POST', {}),
      params
    )

    expect(res.status).toBe(400)
    expect(prisma.stockTransaction.create).not.toHaveBeenCalled()
  })

  it('receives an order whose reception carries a note', async () => {
    // The note used to crash the reception: the body was trimmed instead of
    // the note, and the body is an object.
    const res = await receivePOST(
      makeReq('/api/inventory/purchase-orders/po1/receive', 'POST', {
        notes: 'Receção da tarde, conferida com o fornecedor.',
      }),
      params
    )

    expect(res.status).toBe(200)
    expect(prisma.stockTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          notes: 'Receção da tarde, conferida com o fornecedor.',
        }),
      })
    )
  })
})
