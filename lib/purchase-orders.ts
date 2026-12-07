import { PurchaseOrderStatus } from '@/lib/generated/prisma/enums'

/**
 * The rules of a purchase order, in one place: the states it goes through,
 * the states each one can move to, and the totals of its lines.
 *
 * A purchase order is the clinic's own document: its number belongs to the
 * clinic, and the stock that comes in through it is entered by the clinic
 * that ordered it.
 */

/** A line of an order: what was ordered, how much, at what price. */
export interface OrderLine {
  quantity: number
  unitPrice: number
}

/**
 * The states an order can move to. A received or cancelled order is final.
 * The order itself decides what it does next — the client does not.
 */
const TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  [PurchaseOrderStatus.DRAFT]: [PurchaseOrderStatus.SUBMITTED, PurchaseOrderStatus.CANCELLED],
  [PurchaseOrderStatus.SUBMITTED]: [PurchaseOrderStatus.APPROVED, PurchaseOrderStatus.CANCELLED],
  [PurchaseOrderStatus.APPROVED]: [PurchaseOrderStatus.ORDERED, PurchaseOrderStatus.CANCELLED],
  [PurchaseOrderStatus.ORDERED]: [
    PurchaseOrderStatus.PARTIALLY_RECEIVED,
    PurchaseOrderStatus.RECEIVED,
    PurchaseOrderStatus.CANCELLED,
  ],
  [PurchaseOrderStatus.PARTIALLY_RECEIVED]: [PurchaseOrderStatus.RECEIVED],
  [PurchaseOrderStatus.RECEIVED]: [],
  [PurchaseOrderStatus.CANCELLED]: [],
}

/** Whether an order can move from one state to another. */
export function canTransition(from: PurchaseOrderStatus, to: PurchaseOrderStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false
}

/** The states an order may move to, for the interface. */
export function nextStates(from: PurchaseOrderStatus): PurchaseOrderStatus[] {
  return TRANSITIONS[from] ?? []
}

/** The totals of the lines: the subtotal, the tax and the total. */
export function orderTotals(lines: OrderLine[], taxAmount = 0) {
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
  const round = (value: number) => Math.round(value * 100) / 100
  return {
    subtotal: round(subtotal),
    taxAmount: round(taxAmount),
    totalAmount: round(subtotal + taxAmount),
  }
}

/**
 * The state an order is in once what was received is known: fully received
 * when every line came in whole, partly received otherwise.
 */
export function receivedState(
  lines: Array<{ quantity: number; receivedQty: number }>
): PurchaseOrderStatus {
  const allReceived = lines.every((line) => line.receivedQty >= line.quantity)
  return allReceived ? PurchaseOrderStatus.RECEIVED : PurchaseOrderStatus.PARTIALLY_RECEIVED
}

/** An order can only receive stock while it is with the supplier. */
export function canReceive(status: PurchaseOrderStatus): boolean {
  return status === PurchaseOrderStatus.ORDERED || status === PurchaseOrderStatus.PARTIALLY_RECEIVED
}
