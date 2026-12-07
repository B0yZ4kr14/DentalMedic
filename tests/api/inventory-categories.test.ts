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

import { POST as categoriesPOST } from '@/app/api/inventory/categories/route'
import {
  PUT as categoryPUT,
  DELETE as categoryDELETE,
} from '@/app/api/inventory/categories/[id]/route'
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

// ═════════════════════════════════════════════════════════════════════════════
// A category belongs to a clinic
// ═════════════════════════════════════════════════════════════════════════════

describe('POST /api/inventory/categories', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.inventoryCategory.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.inventoryCategory.create).mockResolvedValue({
      id: 'c1',
      name: 'Materiais',
    } as any)
  })

  it('creates the category inside the clinic', async () => {
    const res = await categoriesPOST(
      makeReq('/api/inventory/categories', 'POST', {
        name: 'Materiais',
        description: 'Materiais de restauração',
      })
    )

    expect(res.status).toBe(201)
    expect(prisma.inventoryCategory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ hospitalId: 'h1', name: 'Materiais' }),
      })
    )
  })

  it('refuses a category without a name', async () => {
    const res = await categoriesPOST(
      makeReq('/api/inventory/categories', 'POST', { description: 'sem nome' })
    )

    expect(res.status).toBe(400)
    expect(prisma.inventoryCategory.create).not.toHaveBeenCalled()
  })

  it('refuses a name that is already used in this clinic', async () => {
    vi.mocked(prisma.inventoryCategory.findFirst).mockResolvedValue({ id: 'c1' } as any)

    const res = await categoriesPOST(
      makeReq('/api/inventory/categories', 'POST', { name: 'Materiais' })
    )

    expect(res.status).toBe(409)
    expect(prisma.inventoryCategory.create).not.toHaveBeenCalled()
  })

  // A parent of another clinic is not a parent of this one.
  it('refuses a parent that is not this clinic’s', async () => {
    const res = await categoriesPOST(
      makeReq('/api/inventory/categories', 'POST', { name: 'Sub', parentId: 'other' })
    )

    expect(res.status).toBe(404)
    expect(prisma.inventoryCategory.create).not.toHaveBeenCalled()
  })

  it('refuses someone who is not an administrator', async () => {
    const user = { id: 'u2', name: 'Reception', role: 'RECEPTIONIST' }
    mockAuth({ user, session: { user } })

    const res = await categoriesPOST(
      makeReq('/api/inventory/categories', 'POST', { name: 'Materiais' })
    )

    expect(res.status).toBe(403)
    expect(prisma.inventoryCategory.create).not.toHaveBeenCalled()
  })
})

describe('PUT /api/inventory/categories/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    // The first read is the category itself; the next one asks whether the
    // name is already used by another category.
    vi.mocked(prisma.inventoryCategory.findFirst).mockResolvedValueOnce({
      id: 'c1',
      name: 'Materiais',
    } as any)
    vi.mocked(prisma.inventoryCategory.findFirst).mockResolvedValue(null)
    vi.mocked(prisma.inventoryCategory.update).mockResolvedValue({ id: 'c1' } as any)
  })

  it('renames the category', async () => {
    const res = await categoryPUT(
      makeReq('/api/inventory/categories/c1', 'PUT', { name: 'Materiais de restauração' }),
      { params: Promise.resolve({ id: 'c1' }) }
    )

    expect(res.status).toBe(200)
    expect(prisma.inventoryCategory.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c1' },
        data: expect.objectContaining({ name: 'Materiais de restauração' }),
      })
    )
  })

  it('refuses a category of another clinic', async () => {
    vi.mocked(prisma.inventoryCategory.findFirst).mockReset()
    vi.mocked(prisma.inventoryCategory.findFirst).mockResolvedValue(null)

    const res = await categoryPUT(
      makeReq('/api/inventory/categories/c1', 'PUT', { name: 'Outro' }),
      { params: Promise.resolve({ id: 'c1' }) }
    )

    expect(res.status).toBe(404)
    expect(prisma.inventoryCategory.update).not.toHaveBeenCalled()
  })

  it('refuses a category under itself', async () => {
    const res = await categoryPUT(
      makeReq('/api/inventory/categories/c1', 'PUT', { parentId: 'c1' }),
      { params: Promise.resolve({ id: 'c1' }) }
    )

    expect(res.status).toBe(400)
    expect(prisma.inventoryCategory.update).not.toHaveBeenCalled()
  })

  // c1 → c2 → c3: moving c1 under c3 would close the circle.
  it('refuses a category under one of its own subcategories', async () => {
    vi.mocked(prisma.inventoryCategory.findFirst)
      .mockResolvedValueOnce({ id: 'c1', name: 'A' } as any)
      .mockResolvedValueOnce({ id: 'c3', parentId: 'c2' } as any)
      .mockResolvedValueOnce({ id: 'c2', parentId: 'c1' } as any)

    const res = await categoryPUT(
      makeReq('/api/inventory/categories/c1', 'PUT', { parentId: 'c3' }),
      { params: Promise.resolve({ id: 'c1' }) }
    )

    expect(res.status).toBe(400)
    expect(prisma.inventoryCategory.update).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/inventory/categories/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth()
    vi.mocked(prisma.inventoryCategory.findFirst).mockResolvedValue({ id: 'c1' } as any)
    vi.mocked(prisma.inventoryItem.count).mockResolvedValue(0)
    vi.mocked(prisma.inventoryCategory.count).mockResolvedValue(0)
    vi.mocked(prisma.inventoryCategory.delete).mockResolvedValue({ id: 'c1' } as any)
  })

  it('deletes a category with nothing in it', async () => {
    const res = await categoryDELETE(makeReq('/api/inventory/categories/c1', 'DELETE'), {
      params: Promise.resolve({ id: 'c1' }),
    })

    expect(res.status).toBe(200)
    expect(prisma.inventoryCategory.delete).toHaveBeenCalledWith({ where: { id: 'c1' } })
  })

  it('refuses a category that still has items', async () => {
    vi.mocked(prisma.inventoryItem.count).mockResolvedValue(3)

    const res = await categoryDELETE(makeReq('/api/inventory/categories/c1', 'DELETE'), {
      params: Promise.resolve({ id: 'c1' }),
    })

    expect(res.status).toBe(409)
    expect(prisma.inventoryCategory.delete).not.toHaveBeenCalled()
  })

  it('refuses a category that still has subcategories', async () => {
    vi.mocked(prisma.inventoryCategory.count).mockResolvedValue(2)

    const res = await categoryDELETE(makeReq('/api/inventory/categories/c1', 'DELETE'), {
      params: Promise.resolve({ id: 'c1' }),
    })

    expect(res.status).toBe(409)
    expect(prisma.inventoryCategory.delete).not.toHaveBeenCalled()
  })
})
