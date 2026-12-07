'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { ClipboardList, Plus, PackageCheck, Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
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
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'

interface OrderLine {
  itemId: string
  quantity: number
  unitPrice: number
}

interface PurchaseOrder {
  id: string
  orderNumber: string
  orderDate: string
  expectedDate: string | null
  receivedDate: string | null
  status: string
  subtotal: number
  taxAmount: number
  totalAmount: number
  notes: string | null
  lineCount: number
  supplier: { id: string; name: string; code: string }
}

interface Item {
  id: string
  sku: string
  name: string
  unit: string
  purchasePrice: number
}

const STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'APPROVED',
  'ORDERED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
] as const

// The states an order can move to, and the label of the button that does it.
const NEXT_ACTION: Record<string, { to: string; label: string } | null> = {
  DRAFT: { to: 'SUBMITTED', label: 'submit' },
  SUBMITTED: { to: 'APPROVED', label: 'approve' },
  APPROVED: { to: 'ORDERED', label: 'order' },
  ORDERED: null,
  PARTIALLY_RECEIVED: null,
  RECEIVED: null,
  CANCELLED: null,
}

const emptyLine = (): OrderLine => ({ itemId: '', quantity: 1, unitPrice: 0 })

export default function PurchaseOrdersPage() {
  const t = useTranslations('inventory.purchaseOrders')
  const tStatus = useTranslations('inventory.purchaseOrderStatus')
  const { toast } = useToast()
  const fmt = useClinicFormatters()

  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string; code: string }>>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [supplierId, setSupplierId] = useState('')
  const [lines, setLines] = useState<OrderLine[]>([emptyLine()])
  const [expectedDate, setExpectedDate] = useState('')
  const [notes, setNotes] = useState('')

  const load = useCallback(async () => {
    try {
      const query = statusFilter !== 'all' ? `?status=${statusFilter}` : ''
      const response = await fetch(`/api/inventory/purchase-orders${query}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || t('loadFailed'))
      setOrders(data.data ?? [])
    } catch (error: any) {
      toast({ title: error.message || t('loadFailed'), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [statusFilter, t, toast])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const loadLookups = async () => {
      try {
        const [itemsResponse, suppliersResponse] = await Promise.all([
          fetch('/api/inventory/items?limit=100'),
          fetch('/api/inventory/suppliers?status=active'),
        ])
        const itemsData = await itemsResponse.json()
        const suppliersData = await suppliersResponse.json()
        setItems(itemsData.data ?? [])
        setSuppliers(suppliersData.data ?? [])
      } catch (error: any) {
        toast({ title: error.message || t('loadFailed'), variant: 'destructive' })
      }
    }
    loadLookups()
  }, [t, toast])

  const openCreate = () => {
    setSupplierId('')
    setLines([emptyLine()])
    setExpectedDate('')
    setNotes('')
    setDialogOpen(true)
  }

  const updateLine = (index: number, patch: Partial<OrderLine>) => {
    setLines(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)))
  }

  const total = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)

  const create = async () => {
    setSaving(true)
    try {
      const response = await fetch('/api/inventory/purchase-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId,
          items: lines.filter((line) => line.itemId),
          expectedDate: expectedDate || null,
          notes,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || t('createFailed'))
      toast({ title: t('created') })
      setDialogOpen(false)
      await load()
    } catch (error: any) {
      toast({ title: error.message || t('createFailed'), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const move = async (order: PurchaseOrder, to: string) => {
    try {
      const response = await fetch(`/api/inventory/purchase-orders/${order.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: to }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || t('updateFailed'))
      toast({ title: t('updated') })
      await load()
    } catch (error: any) {
      toast({ title: error.message || t('updateFailed'), variant: 'destructive' })
    }
  }

  const receive = async (order: PurchaseOrder) => {
    try {
      const response = await fetch(`/api/inventory/purchase-orders/${order.id}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || t('receiveFailed'))
      toast({ title: t('received') })
      await load()
    } catch (error: any) {
      toast({ title: error.message || t('receiveFailed'), variant: 'destructive' })
    }
  }

  const remove = async (order: PurchaseOrder) => {
    try {
      const response = await fetch(`/api/inventory/purchase-orders/${order.id}`, {
        method: 'DELETE',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || t('deleteFailed'))
      toast({ title: t('deleted') })
      await load()
    } catch (error: any) {
      toast({ title: error.message || t('deleteFailed'), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground">{t('subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/inventory">
            <Button variant="outline">{t('backToInventory')}</Button>
          </Link>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('allStatuses')}</SelectItem>
              {STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {tStatus(status)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" />
            {t('newOrder')}
          </Button>
        </div>
      </div>

      <div className="rounded-lg border">
        {loading ? (
          <div className="flex items-center justify-center p-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : orders.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">{t('empty')}</div>
        ) : (
          <div className="divide-y">
            {orders.map((order) => {
              const action = NEXT_ACTION[order.status]
              const canReceive = order.status === 'ORDERED' || order.status === 'PARTIALLY_RECEIVED'
              return (
                <div
                  key={order.id}
                  className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <ClipboardList className="mt-1 h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="font-medium">{order.orderNumber}</p>
                      <p className="text-sm text-muted-foreground">
                        {order.supplier?.name} · {order.lineCount} {t('lines')} ·{' '}
                        {fmt.formatDate(order.orderDate)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-medium">{fmt.formatCurrency(order.totalAmount)}</span>
                    <Badge variant="secondary">{tStatus(order.status)}</Badge>
                    {action && (
                      <Button size="sm" variant="outline" onClick={() => move(order, action.to)}>
                        {t(action.label)}
                      </Button>
                    )}
                    {canReceive && (
                      <Button size="sm" variant="outline" onClick={() => receive(order)}>
                        <PackageCheck className="h-4 w-4 mr-2" />
                        {t('receive')}
                      </Button>
                    )}
                    {order.status !== 'RECEIVED' && (
                      <Button size="sm" variant="ghost" onClick={() => remove(order)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('newTitle')}</DialogTitle>
            <DialogDescription>{t('newDescription')}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t('supplier')}</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger>
                  <SelectValue placeholder={t('supplierPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('lines')}</Label>
              {lines.map((line, index) => (
                <div key={index} className="grid grid-cols-1 gap-2 md:grid-cols-[2fr_1fr_1fr]">
                  <Select
                    value={line.itemId}
                    onValueChange={(value) => {
                      const item = items.find((i) => i.id === value)
                      updateLine(index, {
                        itemId: value,
                        unitPrice: item ? Number(item.purchasePrice) : line.unitPrice,
                      })
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t('itemPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent>
                      {items.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name} ({item.sku})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min={1}
                    value={line.quantity}
                    onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
                    placeholder={t('quantity')}
                  />
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.unitPrice}
                    onChange={(e) => updateLine(index, { unitPrice: Number(e.target.value) })}
                    placeholder={t('unitPrice')}
                  />
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLines([...lines, emptyLine()])}
                disabled={lines.length >= 20}
              >
                <Plus className="h-4 w-4 mr-2" />
                {t('addLine')}
              </Button>
            </div>

            <div className="space-y-2">
              <Label htmlFor="order-expected">{t('expectedDate')}</Label>
              <Input
                id="order-expected"
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="order-notes">{t('notes')}</Label>
              <Textarea
                id="order-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t('notesPlaceholder')}
              />
            </div>

            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">{t('total')}</span>
              <span className="font-medium">{fmt.formatCurrency(total)}</span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              onClick={create}
              disabled={saving || !supplierId || !lines.some((l) => l.itemId)}
            >
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {t('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
