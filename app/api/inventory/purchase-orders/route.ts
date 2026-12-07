import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import prisma from '@/lib/prisma'
import { PurchaseOrderStatus } from '@/lib/generated/prisma/enums'
import { generatePurchaseOrderNo } from '@/lib/billing-utils'
import { orderTotals } from '@/lib/purchase-orders'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

// GET - List the purchase orders of the clinic
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const searchParams = request.nextUrl.searchParams
    const search = searchParams.get('search') || ''
    const supplierId = searchParams.get('supplierId') || ''
    const status = searchParams.get('status') || ''
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '20')
    const skip = (page - 1) * limit

    const where: any = { hospitalId, deletedAt: null }

    if (supplierId) where.supplierId = supplierId

    if (status && status in PurchaseOrderStatus) {
      where.status = status as PurchaseOrderStatus
    }

    if (search) {
      where.OR = [
        { orderNumber: { contains: search } },
        { supplier: { name: { contains: search } } },
        { notes: { contains: search } },
      ]
    }

    const [orders, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true, code: true } },
          items: { select: { id: true, quantity: true, receivedQty: true } },
        },
        orderBy: { orderDate: 'desc' },
        skip,
        take: limit,
      }),
      prisma.purchaseOrder.count({ where }),
    ])

    return NextResponse.json({
      success: true,
      data: orders.map((order) => ({
        ...order,
        subtotal: Number(order.subtotal),
        taxAmount: Number(order.taxAmount),
        totalAmount: Number(order.totalAmount),
        lineCount: order.items.length,
        items: undefined,
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Error fetching purchase orders:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch purchase orders'), details: error.message },
      { status: 500 }
    )
  }
}

// POST - Create a purchase order
export async function POST(request: NextRequest) {
  const { error, hospitalId, session } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  // An order commits money to a supplier: it is an administrator's or an
  // accountant's document.
  if (!['ADMIN', 'ACCOUNTANT'].includes(session.user.role)) {
    return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
  }

  try {
    const body = await request.json()
    const { supplierId, items, expectedDate, notes } = body

    if (!supplierId) {
      return NextResponse.json(
        { error: await translateError('The supplier is required') },
        { status: 400 }
      )
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: await translateError('The order needs at least one item') },
        { status: 400 }
      )
    }

    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, hospitalId, deletedAt: null },
      select: { id: true },
    })
    if (!supplier) {
      return NextResponse.json(
        { error: await translateError('Supplier not found') },
        { status: 404 }
      )
    }

    // Every line names an item of this clinic, with a whole quantity and a
    // price.
    const lines: Array<{ itemId: string; quantity: number; unitPrice: number }> = []
    for (const line of items) {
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

    const totals = orderTotals(lines)

    const order = await prisma.purchaseOrder.create({
      data: {
        hospitalId,
        orderNumber: await generatePurchaseOrderNo(prisma, hospitalId),
        supplierId,
        expectedDate: expectedDate ? new Date(expectedDate) : null,
        notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        totalAmount: totals.totalAmount,
        status: PurchaseOrderStatus.DRAFT,
        items: {
          create: lines.map((line) => ({
            itemId: line.itemId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            amount: line.quantity * line.unitPrice,
          })),
        },
      },
      include: { items: true, supplier: { select: { id: true, name: true, code: true } } },
    })

    return NextResponse.json(
      {
        success: true,
        data: {
          ...order,
          subtotal: Number(order.subtotal),
          taxAmount: Number(order.taxAmount),
          totalAmount: Number(order.totalAmount),
        },
      },
      { status: 201 }
    )
  } catch (error: any) {
    logger.error({ err: error }, 'Error creating purchase order:')
    return NextResponse.json(
      { error: await translateError('Failed to create purchase order'), details: error.message },
      { status: 500 }
    )
  }
}
