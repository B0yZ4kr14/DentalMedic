import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import prisma from '@/lib/prisma'
import { PurchaseOrderStatus, StockTransactionType } from '@/lib/generated/prisma/enums'
import { canReceive, receivedState } from '@/lib/purchase-orders'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

/**
 * Receiving a delivery: what came in enters the stock, and the order says how
 * much of it is still missing.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId, session } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (!['ADMIN', 'ACCOUNTANT'].includes(session.user.role)) {
    return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
  }

  try {
    const { id } = await params
    const body = await request.json().catch(() => ({}))
    const requested: Array<{ itemId: string; quantity: number }> = Array.isArray(body.items)
      ? body.items
      : []
    const notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null

    const order = await prisma.purchaseOrder.findFirst({
      where: { id, hospitalId, deletedAt: null },
      include: { items: true },
    })
    if (!order) {
      return NextResponse.json(
        { error: await translateError('Purchase order not found') },
        { status: 404 }
      )
    }

    if (!canReceive(order.status)) {
      return NextResponse.json(
        { error: await translateError('This order is not waiting for a delivery') },
        { status: 400 }
      )
    }

    // What was asked for, per line. A line that was not mentioned is not
    // received; a line that was not asked for at all comes in whole.
    const asked = new Map<string, number>()
    for (const entry of requested) {
      const itemId = typeof entry?.itemId === 'string' ? entry.itemId : ''
      const quantity = Number(entry?.quantity)
      if (!itemId || !Number.isInteger(quantity) || quantity <= 0) {
        return NextResponse.json(
          { error: await translateError('Every line needs an item and a positive quantity') },
          { status: 400 }
        )
      }
      asked.set(itemId, (asked.get(itemId) ?? 0) + quantity)
    }

    type ReceiveOutcome = {
      status: number
      error?: string
      values?: Record<string, string | number>
      receivedLines?: Array<{ lineId: string; itemId: string; quantity: number }>
      orderStatus?: PurchaseOrderStatus
    }

    const result: ReceiveOutcome = await prisma.$transaction(async (tx) => {
      const receivedLines: Array<{
        lineId: string
        itemId: string
        quantity: number
      }> = []

      for (const line of order.items) {
        const outstanding = line.quantity - line.receivedQty
        if (outstanding <= 0) continue

        const quantity = requested.length === 0 ? outstanding : (asked.get(line.itemId) ?? 0)
        if (quantity <= 0) continue
        if (quantity > outstanding) {
          return {
            status: 400,
            error: 'Only {outstanding} of {ordered} are still missing on this item',
            values: { outstanding, ordered: line.quantity },
          }
        }

        const item = await tx.inventoryItem.findFirst({
          where: { id: line.itemId, hospitalId, deletedAt: null },
          select: { id: true, currentStock: true },
        })
        if (!item) {
          return { status: 404, error: 'Inventory item not found' }
        }

        const previousStock = item.currentStock
        const newStock = previousStock + quantity

        await tx.stockTransaction.create({
          data: {
            hospitalId,
            itemId: item.id,
            type: StockTransactionType.PURCHASE,
            quantity,
            previousStock,
            newStock,
            unitPrice: line.unitPrice,
            totalPrice: Number(line.unitPrice) * quantity,
            supplierId: order.supplierId,
            referenceType: 'PURCHASE_ORDER',
            referenceId: order.id,
            notes: notes ?? `Purchase order ${order.orderNumber}`,
            performedBy: session.user.id,
          },
        })

        await tx.inventoryItem.update({
          where: { id: item.id },
          data: { currentStock: newStock },
        })

        await tx.purchaseOrderItem.update({
          where: { id: line.id },
          data: { receivedQty: line.receivedQty + quantity },
        })

        receivedLines.push({ lineId: line.id, itemId: item.id, quantity })
      }

      if (receivedLines.length === 0) {
        return { status: 400, error: 'There is nothing to receive on this order' }
      }

      const lines = order.items.map((line) => {
        const received = receivedLines.find((r) => r.lineId === line.id)
        return {
          quantity: line.quantity,
          receivedQty: received ? line.receivedQty + received.quantity : line.receivedQty,
        }
      })

      const status = receivedState(lines)

      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: {
          status,
          receivedDate: status === PurchaseOrderStatus.RECEIVED ? new Date() : null,
        },
      })

      return { status: 200, receivedLines, orderStatus: status }
    })

    if (result.status !== 200) {
      return NextResponse.json(
        { error: await translateError(result.error, result.values) },
        { status: result.status }
      )
    }

    const updated = await prisma.purchaseOrder.findFirst({
      where: { id, hospitalId },
      include: { items: true },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updated?.id,
        status: updated?.status,
        receivedDate: updated?.receivedDate,
        items: updated?.items.map((line) => ({
          id: line.id,
          itemId: line.itemId,
          quantity: line.quantity,
          receivedQty: line.receivedQty,
        })),
      },
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Error receiving purchase order:')
    return NextResponse.json(
      { error: await translateError('Failed to receive purchase order'), details: error.message },
      { status: 500 }
    )
  }
}
