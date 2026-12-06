/**
 * Aggregation of dental chart entries into per-tooth state and the summary
 * numbers the chart displays.
 *
 * The chart used to count *entries* instead of *teeth*, which reported a tooth
 * with several findings more than once and a tooth marked both "extraction"
 * and something else twice. Everything here counts **distinct teeth**.
 */

import { computeDmft, type DmftIndex } from './dmft'
import { PERMANENT_TEETH, PRIMARY_TEETH, SURFACE_KEYS, type SurfaceKey } from './teeth'

/** Minimal shape of a `DentalChartEntry` needed by the aggregation. */
export interface ChartEntryLike {
  id?: string
  toothNumber: number
  condition: string
  severity?: string | null
  mesial?: boolean | null
  distal?: boolean | null
  occlusal?: boolean | null
  buccal?: boolean | null
  lingual?: boolean | null
  notes?: string | null
  diagnosedDate?: string | Date | null
  resolvedDate?: string | Date | null
}

/** Aggregated state of a single tooth. */
export interface ToothState {
  toothNumber: number
  /** Most recent entry that is still active, if any. */
  current: ChartEntryLike | null
  /** Condition shown on the chart (the clinically most significant one). */
  condition: string
  severity: string | null
  /** Union of the surfaces of every active finding on this tooth. */
  surfaces: SurfaceKey[]
  /** Active conditions of the tooth, most significant first. */
  conditions: string[]
  isAbsent: boolean
  hasCaries: boolean
  isFilled: boolean
  isCrowned: boolean
  hasImplant: boolean
  hasRootCanal: boolean
  entryCount: number
}

/** Summary shown under the chart. */
export interface ChartSummary {
  /** Number of permanent teeth the chart covers (32). */
  totalTeeth: number
  /** Teeth present in the mouth (total minus absent). */
  presentTeeth: number
  /** Teeth absent (missing or extracted). */
  absentTeeth: number
  decayedTeeth: number
  filledTeeth: number
  crownedTeeth: number
  implantTeeth: number
  rootCanalTeeth: number
  /** Deciduous teeth carrying at least one active finding. */
  primaryTeeth: number
  affectedTeeth: number
  /** WHO DMFT index (28 teeth, third molars excluded). */
  dmft: DmftIndex
  /** DMFT index including the third molars (32 teeth). */
  dmftWithThirdMolars: DmftIndex
}

/**
 * Conditions ordered from the most to the least clinically significant. The
 * chart colours a tooth with the first condition of this list that is active
 * on it, so a tooth that is both decayed and crowned is shown as decayed.
 */
export const CONDITION_PRIORITY: string[] = [
  'EXTRACTION',
  'MISSING',
  'CARIES',
  'ABSCESS',
  'FRACTURED',
  'MOBILITY',
  'SENSITIVE',
  'PERIODONTAL',
  'ROOT_CANAL',
  'BRIDGE',
  'CROWN',
  'FILLED',
  'IMPLANT',
  'HEALTHY',
]

const ABSENT_CONDITIONS = ['MISSING', 'EXTRACTION']

function toTime(value: string | Date | null | undefined): number {
  if (!value) return 0
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isFinite(time) ? time : 0
}

/**
 * Most recent entry of a tooth: the active one with the newest diagnosis
 * date; when every entry has been resolved the most recent resolved entry is
 * returned so the chart can still show the last known state.
 */
export function getCurrentEntry(entries: ChartEntryLike[]): ChartEntryLike | null {
  if (!entries || entries.length === 0) return null

  const sorted = [...entries].sort((a, b) => {
    const dateDiff = toTime(b.diagnosedDate) - toTime(a.diagnosedDate)
    if (dateDiff !== 0) return dateDiff
    // Same date: an active entry wins over a resolved one.
    const aResolved = a.resolvedDate ? 1 : 0
    const bResolved = b.resolvedDate ? 1 : 0
    return aResolved - bResolved
  })

  return sorted[0]
}

/** Surfaces flagged on an entry. */
export function getEntrySurfaces(entry: ChartEntryLike | null): SurfaceKey[] {
  if (!entry) return []
  return SURFACE_KEYS.filter((surface) => entry[surface] === true)
}

/**
 * Order a set of conditions by clinical significance (most significant first).
 */
export function orderConditions(conditions: string[]): string[] {
  const unique = Array.from(new Set(conditions.filter(Boolean)))
  return unique.sort((a, b) => {
    const rankA = CONDITION_PRIORITY.indexOf(a)
    const rankB = CONDITION_PRIORITY.indexOf(b)
    return (
      (rankA === -1 ? CONDITION_PRIORITY.length : rankA) -
      (rankB === -1 ? CONDITION_PRIORITY.length : rankB)
    )
  })
}

/**
 * Group chart entries by tooth and derive the state of each tooth.
 */
export function aggregateToothStates(entries: ChartEntryLike[]): Record<number, ToothState> {
  const grouped = new Map<number, ChartEntryLike[]>()
  for (const entry of entries || []) {
    if (!entry || typeof entry.toothNumber !== 'number') continue
    const bucket = grouped.get(entry.toothNumber)
    if (bucket) bucket.push(entry)
    else grouped.set(entry.toothNumber, [entry])
  }

  const states: Record<number, ToothState> = {}

  for (const [toothNumber, toothEntries] of grouped) {
    const current = getCurrentEntry(toothEntries)
    const active = toothEntries.filter((entry) => !entry.resolvedDate)
    const activeConditions = orderConditions(active.map((entry) => entry.condition))
    const displayCondition = activeConditions[0] ?? current?.condition ?? 'HEALTHY'

    const surfaces = new Set<SurfaceKey>()
    for (const entry of active) {
      for (const surface of getEntrySurfaces(entry)) surfaces.add(surface)
    }

    const has = (condition: string) => activeConditions.includes(condition)

    states[toothNumber] = {
      toothNumber,
      current,
      condition: displayCondition,
      severity: active.find((entry) => entry.condition === displayCondition)?.severity ?? null,
      surfaces: SURFACE_KEYS.filter((surface) => surfaces.has(surface)),
      conditions: activeConditions,
      isAbsent: activeConditions.some((condition) => ABSENT_CONDITIONS.includes(condition)),
      hasCaries: has('CARIES'),
      isFilled: has('FILLED'),
      isCrowned: has('CROWN'),
      hasImplant: has('IMPLANT'),
      hasRootCanal: has('ROOT_CANAL'),
      entryCount: toothEntries.length,
    }
  }

  return states
}

/**
 * Build the summary shown under the chart from the aggregated tooth states.
 *
 * Every count refers to **distinct teeth** and follows the display condition
 * of the tooth (the most significant active finding), so the numbers always
 * agree with what the chart shows.
 */
export function computeChartSummary(states: Record<number, ToothState>): ChartSummary {
  const permanent = PERMANENT_TEETH

  let absentTeeth = 0
  let decayedTeeth = 0
  let filledTeeth = 0
  let crownedTeeth = 0
  let implantTeeth = 0
  let rootCanalTeeth = 0
  let affectedTeeth = 0
  // Findings on deciduous teeth are charted and reported apart: the WHO index
  // covers the permanent dentition only, so counting them there would distort
  // it, but they must not disappear from the record either.
  let primaryTeeth = 0

  const dmftTeeth = permanent.map((toothNumber) => {
    const state = states[toothNumber]
    const conditions = state ? state.conditions : []
    return { toothNumber, conditions }
  })

  for (const toothNumber of permanent) {
    const state = states[toothNumber]
    if (!state) continue

    if (state.condition === 'MISSING' || state.condition === 'EXTRACTION') absentTeeth += 1
    if (state.condition === 'CARIES') decayedTeeth += 1
    if (state.condition === 'FILLED') filledTeeth += 1
    if (state.isCrowned) crownedTeeth += 1
    if (state.hasImplant) implantTeeth += 1
    if (state.hasRootCanal) rootCanalTeeth += 1
    if (state.conditions.length > 0 && state.condition !== 'HEALTHY') affectedTeeth += 1
  }

  for (const toothNumber of PRIMARY_TEETH) {
    const state = states[toothNumber]
    if (!state) continue
    if (state.conditions.length > 0 && state.condition !== 'HEALTHY') primaryTeeth += 1
  }

  return {
    totalTeeth: permanent.length,
    presentTeeth: permanent.length - absentTeeth,
    absentTeeth,
    decayedTeeth,
    filledTeeth,
    crownedTeeth,
    implantTeeth,
    rootCanalTeeth,
    affectedTeeth,
    primaryTeeth,
    dmft: computeDmft(dmftTeeth),
    dmftWithThirdMolars: computeDmft(dmftTeeth, { includeThirdMolars: true }),
  }
}
