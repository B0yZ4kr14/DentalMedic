/**
 * DMFT index (Decayed, Missing, Filled Teeth) — the standard WHO caries
 * experience metric for the permanent dentition.
 *
 * The component rules implemented here follow the WHO "Oral Health Surveys:
 * Basic Methods" definition:
 *
 * - **D** — the tooth carries a carious lesion (decayed).
 * - **M** — the tooth is absent (missing): extracted or lost. A natural tooth
 *   replaced by an implant is still counted as missing, because the natural
 *   tooth is gone; the implant itself is recorded separately.
 * - **F** — the tooth carries a permanent restoration (filled).
 *
 * Deliberate deviations, all visible through the per-tooth `statuses` map:
 *
 * - Each tooth contributes to **at most one** component. A tooth that is both
 *   decayed and filled counts as decayed (D has precedence over F).
 * - A missing tooth counts as missing, whatever else was recorded for it.
 * - Crowns, veneers, root-canal treatments and implants are **not** counted as
 *   "filled": WHO's F component covers restorations only. They are still
 *   reported by the chart summary.
 * - Third molars are excluded by default (WHO excludes them from the index),
 *   but can be included explicitly.
 *
 * Each component is reported per quadrant so the clinician can see where the
 * caries experience is concentrated.
 */

import { PERMANENT_TEETH, type ToothQuadrant } from './teeth'

/** Component a tooth contributes to the index. */
export type DmftStatus = 'D' | 'M' | 'F'

/** DMFT score band. Descriptive banding of the DMFT score, not a validated risk model. */
export type DmftCategory = 'none' | 'low' | 'moderate' | 'high'

export interface DmftQuadrantCounts {
  decayed: number
  missing: number
  filled: number
  dmft: number
}

export interface DmftIndex {
  /** Teeth with an active carious lesion. */
  decayed: number
  /** Teeth absent (extracted, lost or replaced by an implant). */
  missing: number
  /** Teeth restored with a permanent filling. */
  filled: number
  /** DMFT score: decayed + missing + filled. */
  dmft: number
  /** Number of teeth the index was computed over (28 by default). */
  teethExamined: number
  /** Component breakdown per FDI quadrant. */
  byQuadrant: Record<ToothQuadrant, DmftQuadrantCounts>
  /** Component each counted tooth contributed to, keyed by FDI tooth number. */
  statuses: Record<number, DmftStatus>
  /** Band the DMFT score falls into. */
  category: DmftCategory
}

export interface DmftToothState {
  toothNumber: number
  /**
   * Conditions currently recorded for the tooth. When several are active the
   * strongest component wins (M > D > F), so a tooth that is both decayed and
   * filled counts as decayed.
   */
  conditions: string[]
}

export interface ComputeDmftOptions {
  /** Include the third molars (WHO excludes them from the index). */
  includeThirdMolars?: boolean
}

const ABSENT_CONDITIONS = ['MISSING', 'EXTRACTION']
const DECAYED_CONDITIONS = ['CARIES']
const FILLED_CONDITIONS = ['FILLED']
/** An implant replaces a natural tooth: the natural tooth is still absent. */
const IMPLANT_CONDITIONS = ['IMPLANT']

function emptyQuadrant(): DmftQuadrantCounts {
  return { decayed: 0, missing: 0, filled: 0, dmft: 0 }
}

/**
 * Component a single tooth contributes to, or `null` when it is not counted.
 */
export function getDmftStatus(condition: string): DmftStatus | null {
  const value = (condition || '').toUpperCase()
  if (ABSENT_CONDITIONS.includes(value)) return 'M'
  if (DECAYED_CONDITIONS.includes(value)) return 'D'
  if (FILLED_CONDITIONS.includes(value)) return 'F'
  if (IMPLANT_CONDITIONS.includes(value)) return 'M'
  return null
}

/**
 * Component a tooth contributes to when several findings are active at once.
 * Precedence: missing > decayed > filled.
 */
export function getDmftStatusForConditions(conditions: string[]): DmftStatus | null {
  const statuses = (conditions || []).map(getDmftStatus).filter(Boolean) as DmftStatus[]
  if (statuses.includes('M')) return 'M'
  if (statuses.includes('D')) return 'D'
  if (statuses.includes('F')) return 'F'
  return null
}

/** Band a DMFT score falls into. */
export function getDmftCategory(dmft: number): DmftCategory {
  if (dmft <= 0) return 'none'
  if (dmft <= 3) return 'low'
  if (dmft <= 6) return 'moderate'
  return 'high'
}

/**
 * Compute the DMFT index from the current condition of each tooth.
 *
 * @param teeth - Current condition of every tooth to take into account.
 * @param options - `includeThirdMolars` adds the third molars to the index (28 -> 32 teeth).
 */
export function computeDmft(teeth: DmftToothState[], options: ComputeDmftOptions = {}): DmftIndex {
  const includeThirdMolars = options.includeThirdMolars ?? false

  const byQuadrant: Record<ToothQuadrant, DmftQuadrantCounts> = {
    1: emptyQuadrant(),
    2: emptyQuadrant(),
    3: emptyQuadrant(),
    4: emptyQuadrant(),
  }
  const statuses: Record<number, DmftStatus> = {}

  let decayed = 0
  let missing = 0
  let filled = 0
  let teethExamined = 0

  for (const tooth of teeth) {
    const toothNumber = tooth.toothNumber
    const isThirdMolar = toothNumber % 10 === 8
    if (isThirdMolar && !includeThirdMolars) continue

    const quadrant = Math.floor(toothNumber / 10)
    if (quadrant < 1 || quadrant > 4) continue

    teethExamined += 1

    const status = getDmftStatusForConditions(tooth.conditions)
    if (!status) continue

    statuses[toothNumber] = status
    if (status === 'D') decayed += 1
    if (status === 'M') missing += 1
    if (status === 'F') filled += 1

    const bucket = byQuadrant[quadrant as ToothQuadrant]
    if (status === 'D') bucket.decayed += 1
    if (status === 'M') bucket.missing += 1
    if (status === 'F') bucket.filled += 1
  }

  const dmft = decayed + missing + filled
  const quadrants: ToothQuadrant[] = [1, 2, 3, 4]
  for (const quadrant of quadrants) {
    byQuadrant[quadrant].dmft =
      byQuadrant[quadrant].decayed + byQuadrant[quadrant].missing + byQuadrant[quadrant].filled
  }

  return {
    decayed,
    missing,
    filled,
    dmft,
    teethExamined,
    byQuadrant,
    statuses,
    category: getDmftCategory(dmft),
  }
}

/** The 32 permanent teeth, for callers that need the full tooth list. */
export const PERMANENT_TOOTH_NUMBERS = PERMANENT_TEETH
