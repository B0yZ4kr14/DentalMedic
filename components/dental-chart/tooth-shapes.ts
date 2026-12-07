/**
 * Vector anatomy of the permanent dentition.
 *
 * Pure geometry — no React, no DOM — so it can be unit tested and rendered
 * offline (the release contact sheet under `docs/` is generated from these
 * very definitions).
 *
 * Canonical orientation of every shape:
 *
 * - the crown points **down** (maxillary orientation) and the root up;
 * - the **mesial** surface is on the **left**;
 * - the drawing box is 60 x 100 units.
 *
 * `getToothTransform()` mirrors the shape per quadrant so the mesial surface
 * always faces the midline in the frontal chart.
 */

import { getArch, getMesialSide, getToothClass, type ToothClass } from '@/lib/dental'

export interface ToothShape {
  /** Outline of the crown, cervical line included. */
  crown: string
  /** Outlines of the roots. */
  roots: string[]
  /** Bounding box of the crown, used to place the surface regions. */
  crownBox: { x: number; y: number; width: number; height: number }
}

/** Occlusal (chewing surface) outline used by the surface picker. */
export interface OcclusalShape {
  /** Outline of the tooth seen from the chewing surface. */
  outline: string
  /** Bounding box of the outline. */
  box: { x: number; y: number; width: number; height: number }
}

export const VIEW_BOX = '0 0 60 100'
export const OCCLUSAL_VIEW_BOX = '0 0 60 60'

/** Crown shapes, keyed by tooth class. */
export const TOOTH_SHAPES: Record<string, ToothShape> = {
  centralIncisor: {
    crown:
      'M 19,46 C 18,58 15,72 14,79 C 14,84 17,86 21,86 L 39,86 C 43,86 46,84 46,79 C 45,72 42,58 41,46 Z',
    roots: [
      'M 20,47 C 22,38 24,26 26,19 C 27,15 28,13 30,13 C 32,13 33,15 34,19 C 36,26 38,38 40,47 Z',
    ],
    crownBox: { x: 12, y: 44, width: 36, height: 44 },
  },
  lateralIncisor: {
    crown:
      'M 22,46 C 21,58 18,72 17,79 C 17,84 19,86 22,86 L 38,86 C 41,86 43,84 43,79 C 42,72 39,58 38,46 Z',
    roots: [
      'M 23,47 C 24,38 26,26 27,19 C 28,15 29,13 30,13 C 31,13 32,15 33,19 C 34,26 36,38 37,47 Z',
    ],
    crownBox: { x: 15, y: 44, width: 30, height: 44 },
  },
  canine: {
    crown:
      'M 20,46 C 19,58 18,70 20,77 C 23,83 27,88 30,90 C 33,88 37,83 40,77 C 42,70 41,58 40,46 Z',
    roots: [
      'M 21,47 C 23,38 25,26 27,18 C 28,14 29,11 30,11 C 31,11 32,14 33,18 C 35,26 37,38 39,47 Z',
    ],
    crownBox: { x: 17, y: 44, width: 26, height: 47 },
  },
  firstPremolar: {
    crown:
      'M 15,46 C 13,58 13,70 15,76 C 17,80 19,82 21,81 C 25,78 27,75 30,73 C 33,75 35,78 39,81 C 41,82 43,80 45,76 C 47,70 47,58 45,46 Z',
    roots: [
      'M 18,47 C 20,38 23,26 26,17 C 27,13 28,11 30,11 C 32,11 33,13 34,17 C 37,26 40,38 42,47 Z',
    ],
    crownBox: { x: 12, y: 44, width: 36, height: 39 },
  },
  molarUpper: {
    crown:
      'M 8,46 C 6,58 7,69 10,75 C 12,79 15,80 17,78 C 21,75 26,71 30,70 C 34,71 39,75 43,78 C 45,80 48,79 50,75 C 53,69 54,58 52,46 Z',
    roots: [
      'M 10,47 C 11,40 12,31 13,23 C 13,18 14,15 17,14 C 20,15 21,18 21,23 C 22,31 23,40 24,47 Z',
      'M 36,47 C 35,40 34,33 33,26 C 32,22 33,18 36,17 C 39,18 40,22 40,26 C 41,33 42,40 42,47 Z',
    ],
    crownBox: { x: 5, y: 44, width: 50, height: 37 },
  },
  molarLower: {
    crown:
      'M 8,46 C 6,58 7,70 11,76 C 13,79 15,80 17,77 C 19,74 21,74 23,77 C 25,80 28,81 30,81 C 32,81 35,80 37,77 C 39,74 41,74 43,77 C 45,80 47,79 49,76 C 53,70 54,58 52,46 Z',
    roots: [
      'M 10,47 C 11,40 12,32 13,24 C 13,19 14,16 17,15 C 20,16 21,19 21,24 C 22,32 23,40 24,47 Z',
      'M 36,47 C 35,40 34,33 33,26 C 32,22 33,18 36,17 C 39,18 40,22 40,26 C 41,33 42,40 42,47 Z',
    ],
    crownBox: { x: 5, y: 44, width: 50, height: 38 },
  },
}

/** Occlusal outlines used by the surface picker. */
export const OCCLUSAL_SHAPES: Record<string, OcclusalShape> = {
  molar: {
    outline:
      'M 12,14 C 6,14 4,20 4,30 C 4,40 6,46 12,46 L 48,46 C 54,46 56,40 56,30 C 56,20 54,14 48,14 Z',
    box: { x: 4, y: 14, width: 52, height: 32 },
  },
  premolar: {
    outline:
      'M 30,10 C 44,10 50,20 50,30 C 50,40 44,50 30,50 C 16,50 10,40 10,30 C 10,20 16,10 30,10 Z',
    box: { x: 10, y: 10, width: 40, height: 40 },
  },
  anterior: {
    outline: 'M 18,16 C 12,16 12,44 18,44 L 42,44 C 48,44 48,16 42,16 Z',
    box: { x: 12, y: 16, width: 36, height: 28 },
  },
}

/** Shape key used for the facial view of a given tooth. */
export function getShapeKey(fdi: number): string {
  const toothClass: ToothClass = getToothClass(fdi)
  switch (toothClass) {
    case 'centralIncisor':
      return 'centralIncisor'
    case 'lateralIncisor':
      return 'lateralIncisor'
    case 'canine':
      return 'canine'
    case 'firstPremolar':
    case 'secondPremolar':
      return 'firstPremolar'
    case 'firstMolar':
    case 'secondMolar':
    case 'thirdMolar':
      return getArch(fdi) === 'lower' ? 'molarLower' : 'molarUpper'
    default:
      return 'centralIncisor'
  }
}

/** Shape of a tooth in the facial (buccal) view. */
export function getToothShape(fdi: number): ToothShape {
  const key = getShapeKey(fdi)
  return TOOTH_SHAPES[key] ?? TOOTH_SHAPES.centralIncisor
}

/** Shape of the chewing surface of a tooth, used by the surface picker. */
export function getOcclusalShape(fdi: number): OcclusalShape {
  const toothClass = getToothClass(fdi)
  if (
    toothClass === 'centralIncisor' ||
    toothClass === 'lateralIncisor' ||
    toothClass === 'canine'
  ) {
    return OCCLUSAL_SHAPES.anterior
  }
  if (toothClass === 'firstPremolar' || toothClass === 'secondPremolar') {
    return OCCLUSAL_SHAPES.premolar
  }
  return OCCLUSAL_SHAPES.molar
}

/**
 * Transform placing the canonical shape in its chart position.
 *
 * - Lower teeth are flipped vertically so the crown points up.
 * - Quadrants 1 and 4 are mirrored horizontally so the mesial surface faces
 *   the midline, exactly like the frontal chart.
 */
export function getToothTransform(fdi: number): string {
  const parts: string[] = []
  if (getArch(fdi) === 'lower') parts.push('translate(0,100) scale(1,-1)')
  if (getMesialSide(fdi) === 'right') parts.push('translate(60,0) scale(-1,1)')
  return parts.join(' ')
}

export interface SurfaceRegion {
  surface: 'mesial' | 'distal' | 'occlusal' | 'buccal' | 'lingual'
  x: number
  y: number
  width: number
  height: number
}

/**
 * Surface regions of the facial view.
 *
 * The mesial and distal strips run along the proximal edges, the occlusal
 * band covers the chewing edge and the buccal region is the remaining face.
 * The lingual surface is not visible from the front — it is charted through
 * the occlusal picker.
 */
export function getFacialRegions(fdi: number): SurfaceRegion[] {
  const box = getToothShape(fdi).crownBox
  const stripWidth = box.width * 0.24
  const bandHeight = box.height * 0.26
  // The two proximal edges are the sides of the crown and the chewing
  // surface and the buccal face share the middle. The regions are a
  // partition of the crown: a region that overlaps another one takes the
  // clicks away from it, and a surface that cannot be clicked cannot be
  // marked.
  const column = box.width - stripWidth * 2

  return [
    { surface: 'mesial', x: box.x, y: box.y, width: stripWidth, height: box.height },
    {
      surface: 'distal',
      x: box.x + box.width - stripWidth,
      y: box.y,
      width: stripWidth,
      height: box.height,
    },
    {
      surface: 'occlusal',
      x: box.x + stripWidth,
      y: box.y + box.height - bandHeight,
      width: column,
      height: bandHeight,
    },
    {
      surface: 'buccal',
      x: box.x + stripWidth,
      y: box.y,
      width: column,
      height: box.height - bandHeight,
    },
  ]
}

/**
 * Surface regions of the occlusal (chewing surface) view.
 *
 * - Anterior teeth: mesial and distal sit on the proximal edges, the labial
 *   face is on top and the lingual face at the bottom.
 * - Posterior teeth: mesial points towards the front of the mouth (top of the
 *   diagram) and the buccal face is the lateral side.
 */
export function getOcclusalRegions(fdi: number): SurfaceRegion[] {
  const shape = getOcclusalShape(fdi)
  const box = shape.box
  const toothClass = getToothClass(fdi)
  const anterior =
    toothClass === 'centralIncisor' || toothClass === 'lateralIncisor' || toothClass === 'canine'
  const mesialOnRight = getMesialSide(fdi) === 'right'
  // In the occlusal view the buccal face points away from the midline.
  const buccalOnRight = !mesialOnRight

  if (anterior) {
    const strip = box.width * 0.2
    const column = box.width - strip * 2
    const edge = box.height * 0.25
    return [
      {
        surface: 'mesial',
        x: mesialOnRight ? box.x + box.width - strip : box.x,
        y: box.y,
        width: strip,
        height: box.height,
      },
      {
        surface: 'distal',
        x: mesialOnRight ? box.x : box.x + box.width - strip,
        y: box.y,
        width: strip,
        height: box.height,
      },
      { surface: 'buccal', x: box.x + strip, y: box.y, width: column, height: edge },
      {
        surface: 'occlusal',
        x: box.x + strip,
        y: box.y + edge,
        width: column,
        height: box.height - edge * 2,
      },
      {
        surface: 'lingual',
        x: box.x + strip,
        y: box.y + box.height - edge,
        width: column,
        height: edge,
      },
    ]
  }

  const band = box.height * 0.24
  const side = box.width * 0.25
  const middle = box.height - band * 2
  return [
    { surface: 'mesial', x: box.x, y: box.y, width: box.width, height: band },
    {
      surface: 'distal',
      x: box.x,
      y: box.y + box.height - band,
      width: box.width,
      height: band,
    },
    {
      surface: 'buccal',
      x: buccalOnRight ? box.x + box.width - side : box.x,
      y: box.y + band,
      width: side,
      height: middle,
    },
    {
      surface: 'lingual',
      x: buccalOnRight ? box.x : box.x + box.width - side,
      y: box.y + band,
      width: side,
      height: middle,
    },
    {
      surface: 'occlusal',
      x: box.x + side,
      y: box.y + band,
      width: box.width - side * 2,
      height: middle,
    },
  ]
}
