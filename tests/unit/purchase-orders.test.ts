// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  canTransition,
  nextStates,
  orderTotals,
  receivedState,
  canReceive,
} from '@/lib/purchase-orders'
import { PurchaseOrderStatus } from '@/lib/generated/prisma/enums'

// ═════════════════════════════════════════════════════════════════════════════
// The states an order goes through
// ═════════════════════════════════════════════════════════════════════════════

describe('the states of a purchase order', () => {
  it('goes from a draft to the supplier', () => {
    expect(canTransition(PurchaseOrderStatus.DRAFT, PurchaseOrderStatus.SUBMITTED)).toBe(true)
    expect(canTransition(PurchaseOrderStatus.SUBMITTED, PurchaseOrderStatus.APPROVED)).toBe(true)
    expect(canTransition(PurchaseOrderStatus.APPROVED, PurchaseOrderStatus.ORDERED)).toBe(true)
  })

  it('does not skip a state', () => {
    expect(canTransition(PurchaseOrderStatus.DRAFT, PurchaseOrderStatus.ORDERED)).toBe(false)
    expect(canTransition(PurchaseOrderStatus.SUBMITTED, PurchaseOrderStatus.RECEIVED)).toBe(false)
  })

  it('does not go back', () => {
    expect(canTransition(PurchaseOrderStatus.ORDERED, PurchaseOrderStatus.APPROVED)).toBe(false)
    expect(canTransition(PurchaseOrderStatus.RECEIVED, PurchaseOrderStatus.ORDERED)).toBe(false)
  })

  it('ends at a received or cancelled order', () => {
    expect(nextStates(PurchaseOrderStatus.RECEIVED)).toEqual([])
    expect(nextStates(PurchaseOrderStatus.CANCELLED)).toEqual([])
    expect(canTransition(PurchaseOrderStatus.ORDERED, PurchaseOrderStatus.CANCELLED)).toBe(true)
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// The totals of the lines
// ═════════════════════════════════════════════════════════════════════════════

describe('the totals of an order', () => {
  it('adds the lines', () => {
    const totals = orderTotals([
      { quantity: 10, unitPrice: 2.5 },
      { quantity: 4, unitPrice: 100 },
    ])

    expect(totals.subtotal).toBe(425)
    expect(totals.taxAmount).toBe(0)
    expect(totals.totalAmount).toBe(425)
  })

  it('adds the tax', () => {
    const totals = orderTotals([{ quantity: 2, unitPrice: 50 }], 9)

    expect(totals.subtotal).toBe(100)
    expect(totals.taxAmount).toBe(9)
    expect(totals.totalAmount).toBe(109)
  })

  it('rounds to the cent', () => {
    const totals = orderTotals([{ quantity: 3, unitPrice: 0.335 }])

    expect(totals.subtotal).toBe(1.01)
    expect(totals.totalAmount).toBe(1.01)
  })

  it('is zero for an order without lines', () => {
    expect(orderTotals([]).totalAmount).toBe(0)
  })
})

// ═════════════════════════════════════════════════════════════════════════════
// What was received
// ═════════════════════════════════════════════════════════════════════════════

describe('what a delivery leaves of an order', () => {
  it('is received when every line came in whole', () => {
    const state = receivedState([
      { quantity: 10, receivedQty: 10 },
      { quantity: 5, receivedQty: 5 },
    ])

    expect(state).toBe(PurchaseOrderStatus.RECEIVED)
  })

  it('is partly received while a line is missing', () => {
    const state = receivedState([
      { quantity: 10, receivedQty: 10 },
      { quantity: 5, receivedQty: 2 },
    ])

    expect(state).toBe(PurchaseOrderStatus.PARTIALLY_RECEIVED)
  })

  it('only receives while the order is with the supplier', () => {
    expect(canReceive(PurchaseOrderStatus.ORDERED)).toBe(true)
    expect(canReceive(PurchaseOrderStatus.PARTIALLY_RECEIVED)).toBe(true)
    expect(canReceive(PurchaseOrderStatus.DRAFT)).toBe(false)
    expect(canReceive(PurchaseOrderStatus.RECEIVED)).toBe(false)
    expect(canReceive(PurchaseOrderStatus.CANCELLED)).toBe(false)
  })
})
