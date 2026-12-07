import { describe, it, expect } from 'vitest'
import {
  getFacialRegions,
  getOcclusalRegions,
  getOcclusalShape,
  getShapeKey,
  getToothShape,
  getToothTransform,
  TOOTH_SHAPES,
} from '@/components/dental-chart/tooth-shapes'
import { PERMANENT_TEETH } from '@/lib/dental/teeth'

describe('tooth shapes', () => {
  it('provides a shape for every permanent tooth', () => {
    for (const tooth of PERMANENT_TEETH) {
      const shape = getToothShape(tooth)
      expect(shape.crown.length).toBeGreaterThan(20)
      expect(shape.roots.length).toBeGreaterThan(0)
      expect(shape.crownBox.width).toBeGreaterThan(0)
      expect(shape.crownBox.height).toBeGreaterThan(0)
    }
  })

  it('separates the upper and the lower molar', () => {
    expect(getShapeKey(16)).toBe('molarUpper')
    expect(getShapeKey(36)).toBe('molarLower')
    expect(getShapeKey(18)).toBe('molarUpper')
    expect(getShapeKey(38)).toBe('molarLower')
  })

  it('uses the premolar shape for both premolars', () => {
    expect(getShapeKey(14)).toBe('firstPremolar')
    expect(getShapeKey(15)).toBe('firstPremolar')
  })

  it('keeps every shape key resolvable', () => {
    for (const key of Object.keys(TOOTH_SHAPES)) {
      expect(TOOTH_SHAPES[key]).toBeDefined()
    }
  })
})

describe('chart placement', () => {
  it('leaves the upper left quadrant untouched', () => {
    expect(getToothTransform(21)).toBe('')
    expect(getToothTransform(28)).toBe('')
  })

  it('mirrors the right quadrants so the mesial surface faces the midline', () => {
    expect(getToothTransform(18)).toContain('scale(-1,1)')
    expect(getToothTransform(48)).toContain('scale(-1,1)')
    expect(getToothTransform(21)).not.toContain('scale(-1,1)')
  })

  it('flips the lower teeth so the crown points up', () => {
    expect(getToothTransform(31)).toContain('scale(1,-1)')
    expect(getToothTransform(11)).not.toContain('scale(1,-1)')
  })
})

describe('surface regions', () => {
  it('splits the facial view into mesial, distal, occlusal and buccal', () => {
    const regions = getFacialRegions(16)
    expect(regions.map((region) => region.surface)).toEqual([
      'mesial',
      'distal',
      'occlusal',
      'buccal',
    ])
  })

  it('keeps the facial regions inside the crown box', () => {
    for (const tooth of PERMANENT_TEETH) {
      const box = getToothShape(tooth).crownBox
      for (const region of getFacialRegions(tooth)) {
        expect(region.x).toBeGreaterThanOrEqual(box.x - 0.001)
        expect(region.y).toBeGreaterThanOrEqual(box.y - 0.001)
        expect(region.x + region.width).toBeLessThanOrEqual(box.x + box.width + 0.001)
        expect(region.y + region.height).toBeLessThanOrEqual(box.y + box.height + 0.001)
      }
    }
  })

  it('splits the occlusal view into the five chartable surfaces', () => {
    for (const tooth of PERMANENT_TEETH) {
      const regions = getOcclusalRegions(tooth)
      expect(regions).toHaveLength(5)
      expect(new Set(regions.map((region) => region.surface)).size).toBe(5)
      expect(regions.map((region) => region.surface).sort()).toEqual([
        'buccal',
        'distal',
        'lingual',
        'mesial',
        'occlusal',
      ])
    }
  })

  it('puts the mesial surface on the midline side in the occlusal view', () => {
    // Anterior teeth: mesial and distal sit on the proximal edges, so the
    // mesial side follows the midline. Quadrants 1 and 4 are drawn on the left
    // of the chart, where the midline is on the right of the drawn tooth.
    const mesial11 = getOcclusalRegions(11).find((region) => region.surface === 'mesial')!
    const distal11 = getOcclusalRegions(11).find((region) => region.surface === 'distal')!
    expect(mesial11.x).toBeGreaterThan(distal11.x)

    const mesial21 = getOcclusalRegions(21).find((region) => region.surface === 'mesial')!
    const distal21 = getOcclusalRegions(21).find((region) => region.surface === 'distal')!
    expect(mesial21.x).toBeLessThan(distal21.x)
  })

  it('points the mesial surface to the front of the mouth for posterior teeth', () => {
    // In the chewing-surface view of a posterior tooth, mesial is the band
    // towards the front of the mouth (top of the diagram) and distal the band
    // towards the back.
    for (const tooth of [16, 26, 36, 46]) {
      const mesial = getOcclusalRegions(tooth).find((region) => region.surface === 'mesial')!
      const distal = getOcclusalRegions(tooth).find((region) => region.surface === 'distal')!
      expect(mesial.y).toBeLessThan(distal.y)
    }
  })

  it('puts the buccal surface on the outer side of the arch', () => {
    for (const tooth of [16, 26, 36, 46]) {
      const buccal = getOcclusalRegions(tooth).find((region) => region.surface === 'buccal')!
      const lingual = getOcclusalRegions(tooth).find((region) => region.surface === 'lingual')!
      // Quadrants 1 and 4 are drawn on the left of the frontal chart: the
      // buccal face points to the left there, the lingual face to the right.
      const expectedOnLeft = tooth === 16 || tooth === 46
      expect(buccal.x < lingual.x).toBe(expectedOnLeft)
    }
  })

  it('keeps the occlusal regions inside the chewing-surface outline', () => {
    for (const tooth of PERMANENT_TEETH) {
      const box = getOcclusalShape(tooth).box
      for (const region of getOcclusalRegions(tooth)) {
        expect(region.x).toBeGreaterThanOrEqual(box.x - 0.001)
        expect(region.y).toBeGreaterThanOrEqual(box.y - 0.001)
        expect(region.x + region.width).toBeLessThanOrEqual(box.x + box.width + 0.001)
        expect(region.y + region.height).toBeLessThanOrEqual(box.y + box.height + 0.001)
      }
    }
  })

  it('never lets two surfaces of the same view overlap', () => {
    // The regions are painted in order and the clickable ones are painted
    // last, so a region that overlaps another one takes the clicks away
    // from it: a surface that cannot be clicked cannot be marked on a
    // tooth. The regions of a view are a partition of the tooth.
    for (const tooth of PERMANENT_TEETH) {
      for (const regions of [getFacialRegions(tooth), getOcclusalRegions(tooth)]) {
        for (const one of regions) {
          for (const other of regions) {
            if (one === other) continue
            const overlapX =
              Math.min(one.x + one.width, other.x + other.width) - Math.max(one.x, other.x)
            const overlapY =
              Math.min(one.y + one.height, other.y + other.height) - Math.max(one.y, other.y)
            expect(
              overlapX > 0.001 && overlapY > 0.001,
              `the regions of ${one.surface} and ${other.surface} overlap on tooth ${tooth}`
            ).toBe(false)
          }
        }
      }
    }
  })
})
