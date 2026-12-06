'use client'

/**
 * The odontogram as a tooth picker.
 *
 * Same anatomy, same data source and same condition colours as the chart on
 * the patient record (`components/dental-chart/dental-chart.tsx`): this is the
 * standard odontogram of the app, reduced to what the treatment editor needs
 * — picking the teeth a treatment applies to.
 *
 * The picker never writes. The clinical findings stay on the chart tab of the
 * patient record; here it only shows what is already recorded so the clinician
 * picks against the real state of the mouth.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  aggregateToothStates,
  LOWER_LEFT,
  LOWER_RIGHT,
  UPPER_LEFT,
  UPPER_RIGHT,
  getToothNameKey,
  type ChartEntryLike,
} from '@/lib/dental'
import { CONDITION_SWATCH, ToothAnatomy } from './tooth-anatomy'

export interface ToothPickerProps {
  /** Patient whose recorded findings are shown. */
  patientId: string
  /** Teeth currently attached to the treatment. */
  selectedTeeth?: number[]
  /** Called with the new set whenever a tooth is picked or unpicked. */
  onTeethSelect?: (teeth: number[]) => void
}

const EMPTY_TEETH: number[] = []

export function ToothPicker({
  patientId,
  selectedTeeth = EMPTY_TEETH,
  onTeethSelect,
}: ToothPickerProps) {
  const t = useTranslations('clinical.chart')
  const [entries, setEntries] = useState<ChartEntryLike[]>([])
  const [loading, setLoading] = useState(true)

  const fetchEntries = useCallback(async () => {
    try {
      setLoading(true)
      const response = await fetch(`/api/dental-chart?patientId=${patientId}&isActive=true`)
      if (!response.ok) throw new Error('Failed to fetch dental chart')
      const data = await response.json()
      setEntries(Array.isArray(data.entries) ? data.entries : [])
    } catch {
      // The picker is a helper: a failed read leaves the teeth unpainted
      // rather than blocking the treatment form.
      setEntries([])
    } finally {
      setLoading(false)
    }
  }, [patientId])

  useEffect(() => {
    fetchEntries()
  }, [fetchEntries])

  const states = useMemo(() => aggregateToothStates(entries), [entries])

  const toggleTooth = (toothNumber: number) => {
    if (!onTeethSelect) return
    const next = selectedTeeth.includes(toothNumber)
      ? selectedTeeth.filter((tooth) => tooth !== toothNumber)
      : [...selectedTeeth, toothNumber]
    onTeethSelect(next)
  }

  const renderTooth = (toothNumber: number) => {
    const state = states[toothNumber]
    const condition = state?.condition ?? 'HEALTHY'
    const surfaces = state?.surfaces ?? []
    const isSelected = selectedTeeth.includes(toothNumber)
    const swatch = CONDITION_SWATCH[condition]

    return (
      <button
        key={toothNumber}
        type="button"
        onClick={() => toggleTooth(toothNumber)}
        aria-pressed={isSelected}
        aria-label={`${toothNumber} - ${t(`toothName.${getToothNameKey(toothNumber)}`)}`}
        className={`flex w-11 shrink-0 flex-col items-center rounded-md border px-0.5 py-0.5 transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
          isSelected
            ? 'border-primary bg-primary/10 ring-2 ring-primary'
            : 'border-transparent hover:border-primary/40 hover:bg-accent'
        }`}
      >
        <ToothAnatomy
          toothNumber={toothNumber}
          condition={condition}
          surfaces={surfaces}
          className="h-14 w-[34px]"
        />
        <span className="text-[9px] leading-tight font-semibold text-muted-foreground">
          {toothNumber}
        </span>
        {condition !== 'HEALTHY' && swatch && (
          <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${swatch}`} aria-hidden="true" />
        )}
      </button>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('title')}</CardTitle>
        <CardDescription>{t('picker.hint')}</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center gap-1">
            <Skeleton className="h-20 w-11" />
            <Skeleton className="h-20 w-11" />
            <Skeleton className="h-20 w-11" />
          </div>
        ) : (
          <div className="relative rounded-lg bg-pink-50 p-4 dark:bg-pink-900/10">
            {/* Upper jaw */}
            <div className="mb-4 flex justify-center gap-1">
              <div className="flex gap-1">{UPPER_RIGHT.map(renderTooth)}</div>
              <div className="w-4" />
              <div className="flex gap-1">{UPPER_LEFT.map(renderTooth)}</div>
            </div>

            <div className="relative my-4 border-t-2 border-dashed border-border">
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-pink-100 px-2 text-xs text-muted-foreground dark:bg-pink-900/20">
                {t('midline')}
              </span>
            </div>

            {/* Lower jaw */}
            <div className="mt-4 flex justify-center gap-1">
              <div className="flex gap-1">{LOWER_RIGHT.map(renderTooth)}</div>
              <div className="w-4" />
              <div className="flex gap-1">{LOWER_LEFT.map(renderTooth)}</div>
            </div>

            <div className="absolute top-2 left-2 text-xs text-muted-foreground">{t('q1')}</div>
            <div className="absolute top-2 right-2 text-xs text-muted-foreground">{t('q2')}</div>
            <div className="absolute bottom-2 left-2 text-xs text-muted-foreground">{t('q4')}</div>
            <div className="absolute bottom-2 right-2 text-xs text-muted-foreground">{t('q3')}</div>
          </div>
        )}

        <p className="mt-3 text-xs text-muted-foreground">
          {t('picker.selected', { count: selectedTeeth.length })}
        </p>
      </CardContent>
    </Card>
  )
}
