'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { FolderTree, Plus, Pencil, Trash2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'

interface Category {
  id: string
  name: string
  description: string | null
  parentId: string | null
  item_count: number
}

const emptyForm = { name: '', description: '', parentId: '' }

export default function InventoryCategoriesPage() {
  const t = useTranslations('inventory.categories')
  const { toast } = useToast()
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/inventory/categories')
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || t('loadFailed'))
      setCategories(data.data ?? [])
    } catch (error: any) {
      toast({ title: error.message || t('loadFailed'), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [t, toast])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setEditingId(null)
    setForm(emptyForm)
    setDialogOpen(true)
  }

  const openEdit = (category: Category) => {
    setEditingId(category.id)
    setForm({
      name: category.name,
      description: category.description ?? '',
      parentId: category.parentId ?? '',
    })
    setDialogOpen(true)
  }

  const save = async () => {
    setSaving(true)
    try {
      const response = await fetch(
        editingId ? `/api/inventory/categories/${editingId}` : '/api/inventory/categories',
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: form.name,
            description: form.description,
            parentId: form.parentId || null,
          }),
        }
      )
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || t('saveFailed'))
      toast({ title: editingId ? t('updated') : t('created') })
      setDialogOpen(false)
      await load()
    } catch (error: any) {
      toast({ title: error.message || t('saveFailed'), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const remove = async (category: Category) => {
    try {
      const response = await fetch(`/api/inventory/categories/${category.id}`, { method: 'DELETE' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || t('deleteFailed'))
      toast({ title: t('deleted') })
      await load()
    } catch (error: any) {
      toast({ title: error.message || t('deleteFailed'), variant: 'destructive' })
    }
  }

  // The children of a category, by the name of the parent.
  const childrenOf = (id: string) => categories.filter((c) => c.parentId === id)

  const renderCategory = (category: Category, depth = 0) => (
    <div key={category.id}>
      <div className="flex items-center justify-between border-b py-3">
        <div className="flex items-center gap-2" style={{ paddingLeft: depth * 20 }}>
          <FolderTree className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="font-medium">{category.name}</p>
            {category.description && (
              <p className="text-sm text-muted-foreground">{category.description}</p>
            )}
          </div>
          <span className="text-sm text-muted-foreground">
            {t('itemCount', { count: category.item_count })}
          </span>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => openEdit(category)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => remove(category)}
            disabled={category.item_count > 0 || childrenOf(category.id).length > 0}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {childrenOf(category.id).map((child) => renderCategory(child, depth + 1))}
    </div>
  )

  const roots = categories.filter((c) => !c.parentId)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground">{t('subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/inventory">
            <Button variant="outline">{t('backToInventory')}</Button>
          </Link>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" />
            {t('newCategory')}
          </Button>
        </div>
      </div>

      <div className="rounded-lg border">
        {loading ? (
          <div className="flex items-center justify-center p-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : roots.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">{t('empty')}</div>
        ) : (
          roots.map((category) => renderCategory(category))
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? t('editTitle') : t('newTitle')}</DialogTitle>
            <DialogDescription>{t('description')}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="category-name">{t('name')}</Label>
              <Input
                id="category-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t('namePlaceholder')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="category-description">{t('descriptionLabel')}</Label>
              <Textarea
                id="category-description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={t('descriptionPlaceholder')}
              />
            </div>

            <div className="space-y-2">
              <Label>{t('parent')}</Label>
              <Select
                value={form.parentId || 'none'}
                onValueChange={(value) =>
                  setForm({ ...form, parentId: value === 'none' ? '' : value })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('parentPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('noParent')}</SelectItem>
                  {categories
                    .filter((c) => c.id !== editingId)
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              {t('cancel')}
            </Button>
            <Button onClick={save} disabled={saving || !form.name.trim()}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {t('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
