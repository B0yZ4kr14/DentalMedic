'use client'

import { useId } from 'react'
import { useTranslations } from 'next-intl'
import { type SurfaceKey } from '@/lib/dental'
import {
  getFacialRegions,
  getOcclusalRegions,
  getOcclusalShape,
  getToothShape,
  getToothTransform,
  OCCLUSAL_VIEW_BOX,
  VIEW_BOX,
} from './tooth-shapes'

/**
 * Colours of the charting conditions. The swatch classes feed the legend, the
 * fill classes feed the vector anatomy; both are literal Tailwind utilities so
 * the compiler picks them up.
 */
export const CONDITION_SWATCH: Record<string, string> = {
  HEALTHY: 'bg-green-500',
  CARIES: 'bg-red-500',
  FILLED: 'bg-blue-500',
  CROWN: 'bg-yellow-500',
  BRIDGE: 'bg-orange-500',
  IMPLANT: 'bg-purple-500',
  ROOT_CANAL: 'bg-pink-500',
  EXTRACTION: 'bg-gray-700',
  MISSING: 'bg-gray-400',
  FRACTURED: 'bg-amber-600',
  SENSITIVE: 'bg-cyan-500',
  MOBILITY: 'bg-indigo-500',
  ABSCESS: 'bg-rose-600',
  PERIODONTAL: 'bg-teal-600',
}

/** Fill colour of the vector anatomy for each condition. */
export const CONDITION_FILL: Record<string, string> = {
  HEALTHY: 'fill-green-500',
  CARIES: 'fill-red-500',
  FILLED: 'fill-blue-500',
  CROWN: 'fill-yellow-500',
  BRIDGE: 'fill-orange-500',
  IMPLANT: 'fill-purple-500',
  ROOT_CANAL: 'fill-pink-500',
  EXTRACTION: 'fill-gray-700',
  MISSING: 'fill-gray-400',
  FRACTURED: 'fill-amber-600',
  SENSITIVE: 'fill-cyan-500',
  MOBILITY: 'fill-indigo-500',
  ABSCESS: 'fill-rose-600',
  PERIODONTAL: 'fill-teal-600',
}

const ABSENT_CONDITIONS = ['MISSING', 'EXTRACTION']

export interface ToothAnatomyProps {
  /** Tooth in FDI notation. */
  toothNumber: number
  /** Surfaces currently flagged on the tooth. */
  surfaces?: SurfaceKey[]
  /** Condition shown on the tooth. */
  condition?: string
  /** Called when a surface of the tooth is clicked. */
  onSurfaceClick?: (surface: SurfaceKey) => void
  className?: string
}

/**
 * A tooth drawn from the buccal (facial) side, with the charting surfaces
 * highlighted. The lingual surface is not visible from this angle and is
 * charted through the occlusal picker.
 */
export function ToothAnatomy({
  toothNumber,
  surfaces = [],
  condition = 'HEALTHY',
  onSurfaceClick,
  className,
}: ToothAnatomyProps) {
  const clipId = useId().replace(/:/g, '')
  const shape = getToothShape(toothNumber)
  const transform = getToothTransform(toothNumber)
  const regions = getFacialRegions(toothNumber)
  const absent = ABSENT_CONDITIONS.includes(condition)
  const fillClass = CONDITION_FILL[condition] ?? 'fill-green-500'
  const highlighted = new Set(surfaces)

  return (
    <svg
      viewBox={VIEW_BOX}
      className={className}
      role="img"
      aria-label={`Tooth ${toothNumber}`}
      data-testid={`tooth-anatomy-${toothNumber}`}
    >
      <defs>
        <clipPath id={`crown-${clipId}`}>
          <path d={shape.crown} />
        </clipPath>
      </defs>

      <g transform={transform}>
        {shape.roots.map((root, index) => (
          <path
            key={index}
            d={root}
            className={
              absent
                ? 'fill-slate-100 stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600'
                : 'fill-slate-200 stroke-slate-400 dark:fill-slate-700 dark:stroke-slate-500'
            }
            strokeWidth={0.9}
          />
        ))}

        <path
          d={shape.crown}
          className={
            absent
              ? 'fill-slate-50 stroke-slate-400 dark:fill-slate-800/50 dark:stroke-slate-600'
              : 'fill-slate-100 stroke-slate-400 dark:fill-slate-800 dark:stroke-slate-500'
          }
          strokeWidth={0.9}
          strokeDasharray={absent ? '3 2' : undefined}
        />

        {!absent && (
          <g clipPath={`url(#crown-${clipId})`}>
            {/* Surface divisions, so the clinician can see where each surface is. */}
            {regions.map((region) => (
              <rect
                key={`guide-${region.surface}`}
                x={region.x}
                y={region.y}
                width={region.width}
                height={region.height}
                className="fill-transparent stroke-slate-400/60 dark:stroke-slate-500/60"
                strokeWidth={0.5}
                strokeDasharray="2 2"
              />
            ))}

            {/* Highlighted surfaces. */}
            {regions
              .filter((region) => highlighted.has(region.surface))
              .map((region) => (
                <rect
                  key={`fill-${region.surface}`}
                  x={region.x}
                  y={region.y}
                  width={region.width}
                  height={region.height}
                  className={`${fillClass} opacity-90`}
                />
              ))}
          </g>
        )}

        <path
          d={shape.crown}
          className="fill-transparent stroke-slate-500 dark:stroke-slate-400"
          strokeWidth={0.9}
          strokeDasharray={absent ? '3 2' : undefined}
        />

        {/* Clickable surface targets, painted last so they sit on top. */}
        {!absent &&
          onSurfaceClick &&
          regions.map((region) => (
            <rect
              key={`hit-${region.surface}`}
              x={region.x}
              y={region.y}
              width={region.width}
              height={region.height}
              className="fill-transparent cursor-pointer"
              onClick={() => onSurfaceClick(region.surface)}
            />
          ))}
      </g>
    </svg>
  )
}

export interface SurfacePickerProps {
  /** Tooth in FDI notation — decides the shape of the chewing surface. */
  toothNumber: number
  /** Currently flagged surfaces. */
  value: Partial<Record<SurfaceKey, boolean>>
  /** Called when a surface is toggled. */
  onChange: (surface: SurfaceKey, next: boolean) => void
  /** Localized label of every surface, keyed by surface. */
  labels: Record<SurfaceKey, string>
  className?: string
}

/**
 * The chewing surface of a tooth, split into the five chartable surfaces
 * (mesial, distal, occlusal/incisal, buccal and lingual). Clicking a region
 * toggles the surface.
 */
export function SurfacePicker({
  toothNumber,
  value,
  onChange,
  labels,
  className,
}: SurfacePickerProps) {
  const clipId = useId().replace(/:/g, '')
  const t = useTranslations('clinical.chart')
  const shape = getOcclusalShape(toothNumber)
  const regions = getOcclusalRegions(toothNumber)

  return (
    <svg
      viewBox={OCCLUSAL_VIEW_BOX}
      className={className}
      role="group"
      aria-label={t('dialog.surfacesLabel')}
      data-testid="surface-picker"
    >
      <defs>
        <clipPath id={`occlusal-${clipId}`}>
          <path d={shape.outline} />
        </clipPath>
      </defs>

      <path
        d={shape.outline}
        className="fill-slate-100 stroke-slate-400 dark:fill-slate-800 dark:stroke-slate-500"
        strokeWidth={1}
      />

      <g clipPath={`url(#occlusal-${clipId})`}>
        {regions.map((region) => {
          const checked = value[region.surface] === true
          const label = labels[region.surface]
          return (
            <g key={region.surface}>
              <rect
                x={region.x}
                y={region.y}
                width={region.width}
                height={region.height}
                className={
                  checked
                    ? 'fill-red-500/80 stroke-red-700 dark:fill-red-500/70'
                    : 'fill-white/50 stroke-slate-300 dark:fill-white/5 dark:stroke-slate-600'
                }
                strokeWidth={0.8}
              />
              <text
                x={region.x + region.width / 2}
                y={region.y + region.height / 2}
                textAnchor="middle"
                dominantBaseline="central"
                className={
                  checked
                    ? 'fill-white text-[9px] font-semibold'
                    : 'fill-slate-500 text-[9px] font-medium dark:fill-slate-300'
                }
              >
                {label.charAt(0).toUpperCase()}
              </text>
            </g>
          )
        })}
      </g>

      <path
        d={shape.outline}
        className="fill-transparent stroke-slate-500 dark:stroke-slate-400"
        strokeWidth={1}
      />

      {regions.map((region) => {
        const checked = value[region.surface] === true
        const label = labels[region.surface]
        const toggle = () => onChange(region.surface, !checked)
        return (
          <rect
            key={`hit-${region.surface}`}
            x={region.x}
            y={region.y}
            width={region.width}
            height={region.height}
            className="fill-transparent cursor-pointer focus:outline-hidden"
            role="checkbox"
            aria-checked={checked}
            aria-label={label}
            tabIndex={0}
            onClick={toggle}
            onKeyDown={(event) => {
              if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault()
                toggle()
              }
            }}
          />
        )
      })}
    </svg>
  )
}
