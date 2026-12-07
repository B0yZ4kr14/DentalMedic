'use client'

import { useState, useEffect, useCallback, useId, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useToast } from '@/hooks/use-toast'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Loader2 } from 'lucide-react'
import {
  aggregateToothStates,
  computeChartSummary,
  getSurfaceNameKey,
  getToothNameKey,
  LOWER_LEFT,
  LOWER_RIGHT,
  toLabel,
  UPPER_LEFT,
  UPPER_RIGHT,
  type NumberingSystem,
  type SurfaceKey,
} from '@/lib/dental'
import { CONDITION_SWATCH, SurfacePicker, ToothAnatomy } from './tooth-anatomy'

interface DentalChartEntry {
  id: string
  toothNumber: number
  toothNotation: string
  condition: string
  severity: string
  mesial: boolean
  distal: boolean
  occlusal: boolean
  buccal: boolean
  lingual: boolean
  notes?: string
  diagnosedDate: string
  resolvedDate?: string
}

interface DentalChartProps {
  patientId: string
}

// Condition/severity display labels live in the `clinical.chart.condition` /
// `.severity` catalogues, resolved by value; only the value and swatch colour
// stay in code so the stored enum values remain English.
const TOOTH_CONDITIONS = [
  'HEALTHY',
  'CARIES',
  'FILLED',
  'CROWN',
  'BRIDGE',
  'IMPLANT',
  'ROOT_CANAL',
  'EXTRACTION',
  'MISSING',
  'FRACTURED',
  'SENSITIVE',
  'MOBILITY',
  'ABSCESS',
  'PERIODONTAL',
]

const SEVERITY_VALUES = ['MILD', 'MODERATE', 'SEVERE']

const SURFACES: SurfaceKey[] = ['mesial', 'distal', 'occlusal', 'buccal', 'lingual']

interface ToothProps {
  number: number
  label: string
  condition: string
  surfaces: SurfaceKey[]
  onClick: (toothNumber: number) => void
  onSurfaceClick: (toothNumber: number, surface: SurfaceKey) => void
}

function Tooth({ number, label, condition, surfaces, onClick, onSurfaceClick }: ToothProps) {
  const t = useTranslations('clinical.chart')
  const isMissing = condition === 'MISSING' || condition === 'EXTRACTION'

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={() => onClick(number)}
            aria-label={t('tooltip.tooth', { number })}
            className={`flex w-11 shrink-0 flex-col items-center rounded-md border border-transparent px-0.5 py-0.5 transition-colors hover:border-primary/40 hover:bg-accent focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
              isMissing ? 'opacity-60' : ''
            }`}
          >
            <ToothAnatomy
              toothNumber={number}
              condition={condition}
              surfaces={surfaces}
              onSurfaceClick={(surface) => onSurfaceClick(number, surface)}
              className="h-14 w-[34px]"
            />
            <span className="text-[9px] leading-tight font-semibold text-muted-foreground">
              {label}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent>
          <div className="text-sm">
            <p className="font-semibold">
              {number} - {t(`toothName.${getToothNameKey(number)}`)}
            </p>
            <p className={isMissing ? 'text-muted-foreground' : ''}>
              {t.has(`condition.${condition}`) ? t(`condition.${condition}`) : condition}
            </p>
            {surfaces.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t('tooltip.surfaces', {
                  list: surfaces
                    .map((surface) => t(`surfaces.${getSurfaceNameKey(number, surface)}`))
                    .join(', '),
                })}
              </p>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export function DentalChart({ patientId }: DentalChartProps) {
  const { toast } = useToast()
  const t = useTranslations('clinical.chart')
  const { formatDate } = useClinicFormatters()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [chartData, setChartData] = useState<Record<number, DentalChartEntry[]>>({})
  const [selectedTooth, setSelectedTooth] = useState<number | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [notation, setNotation] = useState<NumberingSystem>('FDI')

  // The labels of the dialog point at the two selects. Without the ids the
  // controls have no accessible name: the label is drawn next to them but is
  // not attached to them.
  const fieldId = useId()
  const conditionFieldId = `${fieldId}-condition`
  const severityFieldId = `${fieldId}-severity`
  const notesFieldId = `${fieldId}-notes`

  // Form state for new entry
  const [formCondition, setFormCondition] = useState('CARIES')
  const [formSeverity, setFormSeverity] = useState('MILD')
  const [formNotes, setFormNotes] = useState('')
  const [formSurfaces, setFormSurfaces] = useState<Partial<Record<SurfaceKey, boolean>>>({})

  const fetchChartData = useCallback(async () => {
    try {
      setLoading(true)
      const response = await fetch(`/api/dental-chart?patientId=${patientId}&isActive=true`)
      if (!response.ok) throw new Error('Failed to fetch dental chart')

      const data = await response.json()
      setChartData(data.chartData || {})
    } catch (error) {
      console.error('Error fetching dental chart:', error)
      toast({
        variant: 'destructive',
        title: t('toast.error'),
        description: t('toast.loadError'),
      })
    } finally {
      setLoading(false)
    }
  }, [patientId, toast, t])

  useEffect(() => {
    fetchChartData()
  }, [fetchChartData])

  const entries = useMemo(() => Object.values(chartData).flat(), [chartData])
  const toothStates = useMemo(() => aggregateToothStates(entries), [entries])
  const summary = useMemo(() => computeChartSummary(toothStates), [toothStates])

  const labelFor = useCallback((toothNumber: number) => toLabel(toothNumber, notation), [notation])

  const handleToothClick = (toothNumber: number) => {
    setSelectedTooth(toothNumber)
    const toothEntries = chartData[toothNumber] || []
    const activeEntry = toothEntries.find((e) => !e.resolvedDate)

    if (activeEntry) {
      setFormCondition(activeEntry.condition)
      setFormSeverity(activeEntry.severity)
      setFormNotes(activeEntry.notes || '')
      setFormSurfaces({
        mesial: activeEntry.mesial,
        distal: activeEntry.distal,
        occlusal: activeEntry.occlusal,
        buccal: activeEntry.buccal,
        lingual: activeEntry.lingual,
      })
    } else {
      setFormCondition('CARIES')
      setFormSeverity('MILD')
      setFormNotes('')
      setFormSurfaces({})
    }

    setDialogOpen(true)
  }

  const handleSurfaceClick = (toothNumber: number, surface: SurfaceKey) => {
    setSelectedTooth(toothNumber)
    const toothEntries = chartData[toothNumber] || []
    const activeEntry = toothEntries.find((e) => !e.resolvedDate)

    setFormCondition(activeEntry?.condition ?? 'CARIES')
    setFormSeverity(activeEntry?.severity ?? 'MILD')
    setFormNotes(activeEntry?.notes ?? '')
    setFormSurfaces({
      mesial: activeEntry?.mesial ?? false,
      distal: activeEntry?.distal ?? false,
      occlusal: activeEntry?.occlusal ?? false,
      buccal: activeEntry?.buccal ?? false,
      lingual: activeEntry?.lingual ?? false,
      [surface]: !(activeEntry?.[surface] ?? false),
    })

    setDialogOpen(true)
  }

  const handleSaveEntry = async () => {
    if (!selectedTooth) return

    try {
      setSaving(true)

      const response = await fetch('/api/dental-chart', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          patientId,
          toothNumber: selectedTooth,
          // The chart stores FDI internally; the notation switcher is a display
          // preference and never changes the canonical tooth identifier.
          toothNotation: String(selectedTooth),
          condition: formCondition,
          severity: formSeverity,
          notes: formNotes || undefined,
          mesial: !!formSurfaces.mesial,
          distal: !!formSurfaces.distal,
          occlusal: !!formSurfaces.occlusal,
          buccal: !!formSurfaces.buccal,
          lingual: !!formSurfaces.lingual,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || t('toast.saveError'))
      }

      toast({
        title: t('toast.successTitle'),
        description: t('toast.toothUpdated', { number: selectedTooth }),
      })

      setDialogOpen(false)
      fetchChartData()
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: t('toast.error'),
        description: error.message || t('toast.saveError'),
      })
    } finally {
      setSaving(false)
    }
  }

  const surfaceLabels = useMemo(() => {
    const tooth = selectedTooth ?? 11
    return {
      mesial: t('surfaces.mesial'),
      distal: t('surfaces.distal'),
      occlusal: t(`surfaces.${getSurfaceNameKey(tooth, 'occlusal')}`),
      buccal: t(`surfaces.${getSurfaceNameKey(tooth, 'buccal')}`),
      lingual: t(`surfaces.${getSurfaceNameKey(tooth, 'lingual')}`),
    }
  }, [selectedTooth, t])

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[300px] w-full" />
        </CardContent>
      </Card>
    )
  }

  const renderTooth = (toothNumber: number) => {
    const state = toothStates[toothNumber]
    return (
      <Tooth
        key={toothNumber}
        number={toothNumber}
        label={labelFor(toothNumber)}
        condition={state?.condition ?? 'HEALTHY'}
        surfaces={state?.surfaces ?? []}
        onClick={handleToothClick}
        onSurfaceClick={handleSurfaceClick}
      />
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle>{t('title')}</CardTitle>
            <CardDescription>{t('description')}</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="chart-notation" className="text-xs text-muted-foreground">
              {t('notation.label')}
            </Label>
            <Select
              value={notation}
              onValueChange={(value) => setNotation(value as NumberingSystem)}
            >
              <SelectTrigger id="chart-notation" className="h-8 w-[150px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="FDI">{t('notation.fdi')}</SelectItem>
                <SelectItem value="UNIVERSAL">{t('notation.universal')}</SelectItem>
                <SelectItem value="PALMER">{t('notation.palmer')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {/* Legend */}
        <div className="mb-6 flex flex-wrap gap-2">
          {TOOTH_CONDITIONS.map((condition) => (
            <div key={condition} className="flex items-center gap-1 text-xs">
              <div className={`h-3 w-3 rounded ${CONDITION_SWATCH[condition]}`} />
              <span>
                {t.has(`condition.${condition}`) ? t(`condition.${condition}`) : condition}
              </span>
            </div>
          ))}
        </div>

        {/* Dental Chart Grid */}
        <div className="relative rounded-xl bg-linear-to-b from-pink-50 to-pink-100 p-6 dark:from-pink-950/20 dark:to-pink-900/20">
          {/* Upper jaw label */}
          <div className="mb-2 text-center text-sm font-medium text-muted-foreground">
            {t('upperJaw')}
          </div>

          {/* Upper teeth row */}
          <div className="mb-4 flex justify-center gap-1">
            <div className="flex gap-1">{UPPER_RIGHT.map(renderTooth)}</div>
            <div className="w-4" /> {/* Center gap */}
            <div className="flex gap-1">{UPPER_LEFT.map(renderTooth)}</div>
          </div>

          {/* Divider */}
          <div className="relative my-4 border-t-2 border-dashed border-border">
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-pink-100 px-2 text-xs text-muted-foreground dark:bg-pink-900/20">
              {t('midline')}
            </span>
          </div>

          {/* Lower teeth row */}
          <div className="mt-4 flex justify-center gap-1">
            <div className="flex gap-1">{LOWER_RIGHT.map(renderTooth)}</div>
            <div className="w-4" /> {/* Center gap */}
            <div className="flex gap-1">{LOWER_LEFT.map(renderTooth)}</div>
          </div>

          {/* Lower jaw label */}
          <div className="mt-2 text-center text-sm font-medium text-muted-foreground">
            {t('lowerJaw')}
          </div>

          {/* Quadrant labels */}
          <div className="absolute top-2 left-2 text-xs text-muted-foreground">{t('q1')}</div>
          <div className="absolute top-2 right-2 text-xs text-muted-foreground">{t('q2')}</div>
          <div className="absolute bottom-2 left-2 text-xs text-muted-foreground">{t('q4')}</div>
          <div className="absolute bottom-2 right-2 text-xs text-muted-foreground">{t('q3')}</div>
        </div>

        {/* Summary section */}
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Card className="bg-green-50 dark:bg-green-950/20">
            <CardContent className="pt-4">
              <div className="text-2xl font-bold text-green-600">{summary.presentTeeth}</div>
              <div className="text-sm text-muted-foreground">{t('summary.present')}</div>
            </CardContent>
          </Card>
          <Card className="bg-red-50 dark:bg-red-950/20">
            <CardContent className="pt-4">
              <div className="text-2xl font-bold text-red-600">{summary.decayedTeeth}</div>
              <div className="text-sm text-muted-foreground">{t('summary.caries')}</div>
            </CardContent>
          </Card>
          <Card className="bg-blue-50 dark:bg-blue-950/20">
            <CardContent className="pt-4">
              <div className="text-2xl font-bold text-blue-600">{summary.filledTeeth}</div>
              <div className="text-sm text-muted-foreground">{t('summary.filled')}</div>
            </CardContent>
          </Card>
          <Card className="bg-muted/50">
            <CardContent className="pt-4">
              <div className="text-2xl font-bold text-muted-foreground">{summary.absentTeeth}</div>
              <div className="text-sm text-muted-foreground">{t('summary.missing')}</div>
            </CardContent>
          </Card>
        </div>

        {/* Findings on deciduous teeth sit outside the permanent dentition the
            grid draws, so they are reported here rather than left invisible. */}
        {summary.primaryTeeth > 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            {t('summary.primaryTeeth', { count: summary.primaryTeeth })}
          </p>
        )}

        {/* DMFT index */}
        <Card className="mt-4">
          <CardHeader>
            <CardTitle className="text-base">{t('dmft.title')}</CardTitle>
            <CardDescription>{t('dmft.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-red-50 p-3 text-center dark:bg-red-950/20">
                <div className="text-xl font-bold text-red-600">{summary.dmft.decayed}</div>
                <div className="text-xs text-muted-foreground">{t('dmft.decayed')}</div>
              </div>
              <div className="rounded-lg bg-slate-100 p-3 text-center dark:bg-slate-800/60">
                <div className="text-xl font-bold text-slate-700 dark:text-slate-200">
                  {summary.dmft.missing}
                </div>
                <div className="text-xs text-muted-foreground">{t('dmft.missing')}</div>
              </div>
              <div className="rounded-lg bg-blue-50 p-3 text-center dark:bg-blue-950/20">
                <div className="text-xl font-bold text-blue-600">{summary.dmft.filled}</div>
                <div className="text-xs text-muted-foreground">{t('dmft.filled')}</div>
              </div>
              <div className="rounded-lg bg-primary/10 p-3 text-center">
                <div className="text-xl font-bold text-primary">{summary.dmft.dmft}</div>
                <div className="text-xs text-muted-foreground">{t('dmft.index')}</div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[1, 2, 3, 4].map((quadrant) => {
                const counts = summary.dmft.byQuadrant[quadrant as 1 | 2 | 3 | 4]
                return (
                  <div
                    key={quadrant}
                    className="rounded-md border p-2 text-center text-xs text-muted-foreground"
                  >
                    <div className="font-semibold text-foreground">{t(`q${quadrant}`)}</div>
                    <div className="mt-1">
                      D {counts.decayed} · M {counts.missing} · F {counts.filled}
                    </div>
                  </div>
                )
              })}
            </div>

            <p className="mt-3 text-xs text-muted-foreground">
              {t('dmft.note', { count: summary.dmft.teethExamined })}{' '}
              <span className="font-medium">{t(`dmft.category.${summary.dmft.category}`)}</span>
            </p>
          </CardContent>
        </Card>

        {/* Tooth Detail Dialog */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {t('dialog.title', {
                  number: selectedTooth ?? '',
                  name: selectedTooth ? t(`toothName.${getToothNameKey(selectedTooth)}`) : '',
                })}
              </DialogTitle>
              <DialogDescription>{t('dialog.description')}</DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              {/* Condition */}
              <div className="space-y-2">
                <Label htmlFor={conditionFieldId}>{t('dialog.conditionLabel')}</Label>
                <Select value={formCondition} onValueChange={setFormCondition}>
                  <SelectTrigger id={conditionFieldId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TOOTH_CONDITIONS.map((condition) => (
                      <SelectItem key={condition} value={condition}>
                        <div className="flex items-center gap-2">
                          <div className={`h-3 w-3 rounded ${CONDITION_SWATCH[condition]}`} />
                          {t.has(`condition.${condition}`)
                            ? t(`condition.${condition}`)
                            : condition}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Severity */}
              <div className="space-y-2">
                <Label htmlFor={severityFieldId}>{t('dialog.severityLabel')}</Label>
                <Select value={formSeverity} onValueChange={setFormSeverity}>
                  <SelectTrigger id={severityFieldId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SEVERITY_VALUES.map((level) => (
                      <SelectItem key={level} value={level}>
                        {t(`severity.${level}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Surfaces affected */}
              <div className="space-y-2">
                <Label>{t('dialog.surfacesLabel')}</Label>
                <div className="flex items-start gap-4">
                  <SurfacePicker
                    toothNumber={selectedTooth ?? 11}
                    value={formSurfaces}
                    labels={surfaceLabels}
                    onChange={(surface, next) =>
                      setFormSurfaces((prev) => ({ ...prev, [surface]: next }))
                    }
                    className="h-32 w-32 shrink-0"
                  />
                  <ul className="flex-1 space-y-1 text-sm text-muted-foreground">
                    {SURFACES.map((surface) => {
                      const flagged = formSurfaces[surface] === true
                      return (
                        <li key={surface}>
                          <button
                            type="button"
                            aria-pressed={flagged}
                            onClick={() =>
                              setFormSurfaces((prev) => ({ ...prev, [surface]: !flagged }))
                            }
                            className="flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span
                              className={`inline-block h-2.5 w-2.5 rounded-sm ${
                                flagged ? 'bg-red-500' : 'bg-muted'
                              }`}
                            />
                            {surfaceLabels[surface]}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
                <p className="text-xs text-muted-foreground">{t('surfacePicker.hint')}</p>
              </div>

              {/* Notes */}
              <div className="space-y-2">
                <Label htmlFor={notesFieldId}>{t('dialog.notesLabel')}</Label>
                <Textarea
                  id={notesFieldId}
                  placeholder={t('dialog.notesPlaceholder')}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                />
              </div>

              {/* History */}
              {selectedTooth && chartData[selectedTooth]?.length > 0 && (
                <div className="space-y-2">
                  <Label>{t('dialog.historyLabel')}</Label>
                  <div className="max-h-32 space-y-2 overflow-y-auto">
                    {chartData[selectedTooth].map((entry) => (
                      <div
                        key={entry.id}
                        className={`rounded p-2 text-sm ${
                          entry.resolvedDate ? 'bg-muted' : 'bg-blue-50 dark:bg-blue-950/20'
                        }`}
                      >
                        <div className="flex justify-between">
                          <Badge variant={entry.resolvedDate ? 'outline' : 'default'}>
                            {t.has(`condition.${entry.condition}`)
                              ? t(`condition.${entry.condition}`)
                              : entry.condition}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatDate(entry.diagnosedDate)}
                          </span>
                        </div>
                        {entry.notes && (
                          <p className="mt-1 text-xs text-muted-foreground">{entry.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                {t('dialog.cancel')}
              </Button>
              <Button onClick={handleSaveEntry} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('dialog.save')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
