import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import prisma from '@/lib/prisma'
import { PurchaseOrderStatus } from '@/lib/generated/prisma/enums'
import { canTransition, nextStates, orderTotals } from '@/lib/purchase-orders'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

// GET - One purchase order with its lines
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params

    const order = await prisma.purchaseOrder.findFirst({
      where: { id, hospitalId, deletedAt: null },
      include: {
        supplier: { select: { id: true, name: true, code: true, phone: true, email: true } },
        items: {
          include: {
            item: { select: { id: true, sku: true, name: true, unit: true } },
          },
        },
      },
    })

    if (!order) {
      return NextResponse.json(
        { error: await translateError('Purchase order not found') },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        ...order,
        subtotal: Number(order.subtotal),
        taxAmount: Number(order.taxAmount),
        totalAmount: Number(order.totalAmount),
        items: order.items.map((line) => ({
          ...line,
          unitPrice: Number(line.unitPrice),
          amount: Number(line.amount),
        })),
        nextStates: nextStates(order.status),
      },
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Error fetching purchase order:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch purchase order'), details: error.message },
      { status: 500 }
    )
  }
}

// PUT - Update a purchase order
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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
    const body = await request.json()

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

    const data: Record<string, unknown> = {}

    if (body.status !== undefined && body.status !== order.status) {
      const target = body.status as PurchaseOrderStatus
      if (!(target in PurchaseOrderStatus)) {
        return NextResponse.json(
          { error: await translateError('The status is not one of the known ones') },
          { status: 400 }
        )
      }
      if (!canTransition(order.status, target)) {
        return NextResponse.json(
          {
            error: await translateError('The order cannot move from {from} to {to}', {
              from: order.status,
              to: target,
            }),
          },
          { status: 400 }
        )
      }
      data.status = target
    }

    if (body.expectedDate !== undefined) {
      data.expectedDate = body.expectedDate ? new Date(body.expectedDate) : null
    }

    if (body.notes !== undefined) {
      data.notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null
    }

    // The lines can change while the order is still a draft: once it has been
    // ordered, what was received is tied to them.
    if (Array.isArray(body.items)) {
      if (order.status !== PurchaseOrderStatus.DRAFT) {
        return NextResponse.json(
          {
            error: await translateError(
              'The lines of an order can only change while it is a draft'
            ),
          },
          { status: 400 }
        )
      }

      const lines: Array<{ itemId: string; quantity: number; unitPrice: number }> = []
      for (const line of body.items) {
        const itemId = typeof line?.itemId === 'string' ? line.itemId : ''
        const quantity = Number(line?.quantity)
        const unitPrice = Number(line?.unitPrice)

        if (!itemId || !Number.isInteger(quantity) || quantity <= 0) {
          return NextResponse.json(
            { error: await translateError('Every line needs an item and a positive quantity') },
            { status: 400 }
          )
        }
        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          return NextResponse.json(
            { error: await translateError('Every line needs a valid unit price') },
            { status: 400 }
          )
        }

        const item = await prisma.inventoryItem.findFirst({
          where: { id: itemId, hospitalId, deletedAt: null },
          select: { id: true },
        })
        if (!item) {
          return NextResponse.json(
            { error: await translateError('Inventory item not found') },
            { status: 404 }
          )
        }

        lines.push({ itemId, quantity, unitPrice })
      }

      if (lines.length === 0) {
        return NextResponse.json(
          { error: await translateError('The order needs at least one item') },
          { status: 400 }
        )
      }

      const totals = orderTotals(lines)
      data.subtotal = totals.subtotal
      data.taxAmount = totals.taxAmount
      data.totalAmount = totals.totalAmount

      await prisma.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } })
      await prisma.purchaseOrderItem.createMany({
        data: lines.map((line) => ({
          purchaseOrderId: id,
          itemId: line.itemId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          amount: line.quantity * line.unitPrice,
        })),
      })
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data,
      include: { items: true },
    })

    return NextResponse.json({
      success: true,
      data: {
        ...updated,
        subtotal: Number(updated.subtotal),
        taxAmount: Number(updated.taxAmount),
        totalAmount: Number(updated.totalAmount),
      },
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Error updating purchase order:')
    return NextResponse.json(
      { error: await translateError('Failed to update purchase order'), details: error.message },
      { status: 500 }
    )
  }
}

// DELETE - Remove a purchase order
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

    const order = await prisma.purchaseOrder.findFirst({
      where: { id, hospitalId, deletedAt: null },
      select: { id: true, status: true },
    })
    if (!order) {
      return NextResponse.json(
        { error: await translateError('Purchase order not found') },
        { status: 404 }
      )
    }

    // A received order is part of the clinic's history: it stays, cancelled
    // rather than removed.
    if (order.status === PurchaseOrderStatus.RECEIVED) {
      await prisma.purchaseOrder.update({
        where: { id },
        data: { status: PurchaseOrderStatus.CANCELLED },
      })
      return NextResponse.json({
        success: true,
        message: 'The order was cancelled because it had already been received',
      })
    }

    await prisma.purchaseOrder.update({
      where: { id },
      data: { deletedAt: new Date() },
    })

    return NextResponse.json({ success: true })
  } catch (error: any) {
    logger.error({ err: error }, 'Error deleting purchase order:')
    return NextResponse.json(
      { error: await translateError('Failed to delete purchase order'), details: error.message },
      { status: 500 }
    )
  }
}
