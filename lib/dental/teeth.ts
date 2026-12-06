/**
 * Tooth model shared by the dental chart: FDI identifiers, tooth classes,
 * arches, quadrants and the five charting surfaces stored by
 * `DentalChartEntry` (`mesial`, `distal`, `occlusal`, `buccal`, `lingual`).
 *
 * Everything here is pure and side-effect free so it can be unit tested and
 * reused by the API layer.
 */

/** The five surfaces a chart entry can be recorded against. */
export type SurfaceKey = 'mesial' | 'distal' | 'occlusal' | 'buccal' | 'lingual'

/** Surface keys in the order they are rendered and stored. */
export const SURFACE_KEYS: SurfaceKey[] = ['mesial', 'distal', 'occlusal', 'buccal', 'lingual']

/** Clinical class of a tooth. */
export type ToothClass =
  | 'centralIncisor'
  | 'lateralIncisor'
  | 'canine'
  | 'firstPremolar'
  | 'secondPremolar'
  | 'firstMolar'
  | 'secondMolar'
  | 'thirdMolar'

/** Jaw a tooth belongs to. */
export type ToothArch = 'upper' | 'lower'

/** Permanent FDI quadrants. */
export type ToothQuadrant = 1 | 2 | 3 | 4

/** Side of the mouth a tooth belongs to (patient's perspective). */
export type ToothSide = 'right' | 'left'

/** Upper right quadrant, chart order (posterior -> anterior). */
export const UPPER_RIGHT: number[] = [18, 17, 16, 15, 14, 13, 12, 11]
/** Upper left quadrant, chart order (anterior -> posterior). */
export const UPPER_LEFT: number[] = [21, 22, 23, 24, 25, 26, 27, 28]
/** Lower right quadrant, chart order (posterior -> anterior). */
export const LOWER_RIGHT: number[] = [48, 47, 46, 45, 44, 43, 42, 41]
/** Lower left quadrant, chart order (anterior -> posterior). */
export const LOWER_LEFT: number[] = [31, 32, 33, 34, 35, 36, 37, 38]

/** The 32 permanent teeth, in the order the chart displays them. */
export const PERMANENT_TEETH: number[] = [
  ...UPPER_RIGHT,
  ...UPPER_LEFT,
  ...LOWER_RIGHT,
  ...LOWER_LEFT,
]

/** The 20 primary (deciduous) teeth, in quadrant order. */
export const PRIMARY_TEETH: number[] = [
  55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 75, 74, 73, 72, 71, 85, 84, 83, 82, 81,
]

/**
 * Screen side of the mesial surface for a tooth drawn in the frontal chart
 * (the clinician faces the patient, so the patient's right is on the left).
 *
 * The mesial surface always faces the midline: for quadrants 1 and 4 the
 * midline is to the right of the drawn tooth, for quadrants 2 and 3 to the left.
 */
export function getMesialSide(fdi: number): 'left' | 'right' {
  const quadrant = Math.floor(fdi / 10)
  return quadrant === 1 || quadrant === 4 ? 'right' : 'left'
}

/** Jaw a tooth belongs to. Primary teeth use quadrants 5-8 (5/6 upper, 7/8 lower). */
export function getArch(fdi: number): ToothArch {
  const quadrant = Math.floor(fdi / 10)
  return quadrant === 1 || quadrant === 2 || quadrant === 5 || quadrant === 6 ? 'upper' : 'lower'
}

/** Side of the mouth a tooth belongs to (patient's perspective). */
export function getSide(fdi: number): ToothSide {
  const quadrant = Math.floor(fdi / 10)
  return quadrant === 1 || quadrant === 4 || quadrant === 5 || quadrant === 8 ? 'right' : 'left'
}

/** Permanent FDI quadrant of a tooth, or `null` for primary teeth / invalid numbers. */
export function getQuadrant(fdi: number): ToothQuadrant | null {
  const quadrant = Math.floor(fdi / 10)
  if (quadrant >= 1 && quadrant <= 4) return quadrant as ToothQuadrant
  return null
}

/** True for incisors and canines (the teeth whose chewing surface is an incisal edge). */
export function isAnterior(fdi: number): boolean {
  const position = fdi % 10
  return position >= 1 && position <= 3
}

/** Clinical class of a tooth. */
export function getToothClass(fdi: number): ToothClass {
  const position = fdi % 10
  switch (position) {
    case 1:
      return 'centralIncisor'
    case 2:
      return 'lateralIncisor'
    case 3:
      return 'canine'
    case 4:
      return 'firstPremolar'
    case 5:
      return 'secondPremolar'
    case 6:
      return 'firstMolar'
    case 7:
      return 'secondMolar'
    case 8:
      return 'thirdMolar'
    default:
      return 'centralIncisor'
  }
}

/**
 * Catalogue key of the localized tooth name (`clinical.chart.toothName.*`).
 */
export function getToothNameKey(fdi: number): string {
  switch (getToothClass(fdi)) {
    case 'centralIncisor':
      return 'centralIncisor'
    case 'lateralIncisor':
      return 'lateralIncisor'
    case 'canine':
      return 'canine'
    case 'firstPremolar':
      return 'firstPremolar'
    case 'secondPremolar':
      return 'secondPremolar'
    case 'firstMolar':
      return 'firstMolar'
    case 'secondMolar':
      return 'secondMolar'
    case 'thirdMolar':
      return 'thirdMolar'
    default:
      return 'centralIncisor'
  }
}

/**
 * Localized naming of the five surfaces for a tooth. The database always
 * stores `occlusal` / `buccal` / `lingual`, but the chart shows the clinically
 * correct term: an incisor has an *incisal* edge, a *labial* face and a
 * *palatal* surface in the maxilla.
 */
export function getSurfaceNaming(fdi: number): {
  occlusal: 'occlusal' | 'incisal'
  buccal: 'buccal' | 'facial'
  lingual: 'lingual' | 'palatal'
} {
  const anterior = isAnterior(fdi)
  const upper = getArch(fdi) === 'upper'
  return {
    occlusal: anterior ? 'incisal' : 'occlusal',
    buccal: anterior ? 'facial' : 'buccal',
    lingual: upper ? 'palatal' : 'lingual',
  }
}

/**
 * Catalogue key of a surface for a given tooth (`clinical.chart.surfaces.*`).
 * Mesial and distal keep their name on every tooth; the other three follow the
 * clinical naming of the tooth.
 */
export function getSurfaceNameKey(fdi: number, surface: SurfaceKey): string {
  if (surface === 'mesial' || surface === 'distal') return surface
  return getSurfaceNaming(fdi)[surface]
}
