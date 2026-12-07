import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import prisma from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

/**
 * The category the given one hangs under, if any. Walks up the hierarchy so
 * that a category can never be moved under itself or under one of its own
 * descendants — that would make the tree circular.
 */
async function descendantOf(
  categoryId: string,
  candidateParentId: string,
  hospitalId: string
): Promise<boolean> {
  let current: string | null = candidateParentId
  const seen = new Set<string>()

  while (current && !seen.has(current)) {
    if (current === categoryId) return true
    seen.add(current)
    const parent: { parentId: string | null } | null = await prisma.inventoryCategory.findFirst({
      where: { id: current, hospitalId },
      select: { parentId: true },
    })
    current = parent?.parentId ?? null
  }

  return false
}

// PUT - Update a category
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId, session } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
  }

  try {
    const { id } = await params
    const body = await request.json()

    const existing = await prisma.inventoryCategory.findFirst({
      where: { id, hospitalId },
      select: { id: true, name: true },
    })
    if (!existing) {
      return NextResponse.json(
        { error: await translateError('Category not found') },
        { status: 404 }
      )
    }

    const data: {
      name?: string
      description?: string | null
      parentId?: string | null
    } = {}

    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name) {
        return NextResponse.json(
          { error: await translateError('The category name is required') },
          { status: 400 }
        )
      }
      const duplicate = await prisma.inventoryCategory.findFirst({
        where: { hospitalId, name, NOT: { id } },
        select: { id: true },
      })
      if (duplicate) {
        return NextResponse.json(
          { error: await translateError('A category with this name already exists') },
          { status: 409 }
        )
      }
      data.name = name
    }

    if (body.description !== undefined) {
      data.description =
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : null
    }

    if (body.parentId !== undefined) {
      const parentId = typeof body.parentId === 'string' && body.parentId ? body.parentId : null
      if (parentId) {
        if (parentId === id) {
          return NextResponse.json(
            { error: await translateError('A category cannot be its own parent') },
            { status: 400 }
          )
        }
        const parent = await prisma.inventoryCategory.findFirst({
          where: { id: parentId, hospitalId },
          select: { id: true },
        })
        if (!parent) {
          return NextResponse.json(
            { error: await translateError('Parent category not found') },
            { status: 404 }
          )
        }
        if (await descendantOf(id, parentId, hospitalId)) {
          return NextResponse.json(
            {
              error: await translateError(
                'A category cannot be moved under one of its own subcategories'
              ),
            },
            { status: 400 }
          )
        }
      }
      data.parentId = parentId
    }

    const category = await prisma.inventoryCategory.update({
      where: { id },
      data,
    })

    return NextResponse.json({ success: true, data: category })
  } catch (error: any) {
    logger.error({ err: error }, 'Error updating category:')
    return NextResponse.json(
      { error: await translateError('Failed to update category'), details: error.message },
      { status: 500 }
    )
  }
}

// DELETE - Delete a category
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

  if (session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
  }

  try {
    const { id } = await params

    const existing = await prisma.inventoryCategory.findFirst({
      where: { id, hospitalId },
      select: { id: true },
    })
    if (!existing) {
      return NextResponse.json(
        { error: await translateError('Category not found') },
        { status: 404 }
      )
    }

    // A category with items or with subcategories cannot go: the items would
    // lose their category and the subcategories would lose their parent.
    const [itemCount, childCount] = await Promise.all([
      prisma.inventoryItem.count({ where: { categoryId: id } }),
      prisma.inventoryCategory.count({ where: { parentId: id } }),
    ])

    if (itemCount > 0) {
      return NextResponse.json(
        { error: await translateError('This category still has items') },
        { status: 409 }
      )
    }

    if (childCount > 0) {
      return NextResponse.json(
        { error: await translateError('This category still has subcategories') },
        { status: 409 }
      )
    }

    await prisma.inventoryCategory.delete({ where: { id } })

    return NextResponse.json({ success: true })
  } catch (error: any) {
    logger.error({ err: error }, 'Error deleting category:')
    return NextResponse.json(
      { error: await translateError('Failed to delete category'), details: error.message },
      { status: 500 }
    )
  }
}
