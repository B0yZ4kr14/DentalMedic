import { describe, it, expect } from 'vitest'
import { toLabel, isPermanentFdi, isPrimaryFdi, NUMBERING_SYSTEMS } from '@/lib/dental/numbering'
import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  getArch,
  getMesialSide,
  getQuadrant,
  getSide,
  getSurfaceNaming,
  getToothClass,
  getToothNameKey,
  isAnterior,
  SURFACE_KEYS,
} from '@/lib/dental/teeth'

describe('numbering systems', () => {
  it('exposes the three supported systems', () => {
    expect(NUMBERING_SYSTEMS).toEqual(['FDI', 'UNIVERSAL', 'PALMER'])
  })

  it('keeps the FDI number untouched', () => {
    expect(toLabel(14, 'FDI')).toBe('14')
    expect(toLabel('14', 'FDI')).toBe('14')
  })

  it('converts the documented examples', () => {
    expect(toLabel(14, 'UNIVERSAL')).toBe('5')
    expect(toLabel(14, 'PALMER')).toBe('UR-4')
    expect(toLabel(55, 'UNIVERSAL')).toBe('A')
  })

  it('maps the permanent dentition to the Universal numbers 1-32', () => {
    const universal = PERMANENT_TEETH.map((tooth) => Number(toLabel(tooth, 'UNIVERSAL')))
    expect(universal).toHaveLength(32)
    expect([...universal].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 32 }, (_, index) => index + 1)
    )
  })

  it('maps the primary dentition to the Universal letters A-T', () => {
    const letters = PRIMARY_TEETH.map((tooth) => toLabel(tooth, 'UNIVERSAL')).sort()
    expect(letters).toHaveLength(20)
    expect(new Set(letters).size).toBe(20)
    expect(letters[0]).toBe('A')
    expect(letters[19]).toBe('T')
  })

  it('maps the primary dentition to Palmer quadrants', () => {
    // Palmer labels the primary teeth from the midline outwards: A is the
    // central incisor of the quadrant, E the second molar.
    expect(toLabel(51, 'PALMER')).toBe('UR-A')
    expect(toLabel(55, 'PALMER')).toBe('UR-E')
    expect(toLabel(61, 'PALMER')).toBe('UL-A')
    expect(toLabel(65, 'PALMER')).toBe('UL-E')
    expect(toLabel(71, 'PALMER')).toBe('LL-A')
    expect(toLabel(75, 'PALMER')).toBe('LL-E')
    expect(toLabel(81, 'PALMER')).toBe('LR-A')
    expect(toLabel(85, 'PALMER')).toBe('LR-E')
  })

  it('numbers the primary dentition with the Universal letters A-T', () => {
    // The Universal sequence runs around the arch like the permanent one:
    // A is the upper right second molar, E the upper right central incisor.
    expect(toLabel(55, 'UNIVERSAL')).toBe('A')
    expect(toLabel(51, 'UNIVERSAL')).toBe('E')
    expect(toLabel(61, 'UNIVERSAL')).toBe('F')
    expect(toLabel(65, 'UNIVERSAL')).toBe('J')
    expect(toLabel(75, 'UNIVERSAL')).toBe('K')
    expect(toLabel(71, 'UNIVERSAL')).toBe('O')
    expect(toLabel(81, 'UNIVERSAL')).toBe('P')
    expect(toLabel(85, 'UNIVERSAL')).toBe('T')
  })

  it('maps the permanent dentition to Palmer quadrants', () => {
    expect(toLabel(18, 'PALMER')).toBe('UR-8')
    expect(toLabel(28, 'PALMER')).toBe('UL-8')
    expect(toLabel(38, 'PALMER')).toBe('LL-8')
    expect(toLabel(48, 'PALMER')).toBe('LR-8')
  })

  it('returns the input when the tooth cannot be mapped', () => {
    expect(toLabel(99, 'UNIVERSAL')).toBe('99')
    expect(toLabel(0, 'PALMER')).toBe('0')
    expect(toLabel('abc', 'FDI')).toBe('abc')
    expect(toLabel(Number.NaN, 'UNIVERSAL')).toBe('NaN')
  })

  it('classifies permanent and primary teeth', () => {
    expect(isPermanentFdi(11)).toBe(true)
    expect(isPermanentFdi(48)).toBe(true)
    expect(isPermanentFdi(51)).toBe(false)
    expect(isPrimaryFdi(51)).toBe(true)
    expect(isPrimaryFdi(85)).toBe(true)
    expect(isPrimaryFdi(18)).toBe(false)
  })
})

describe('tooth model', () => {
  it('lists the 32 permanent teeth without duplicates', () => {
    expect(PERMANENT_TEETH).toHaveLength(32)
    expect(new Set(PERMANENT_TEETH).size).toBe(32)
  })

  it('lists the 20 primary teeth without duplicates', () => {
    expect(PRIMARY_TEETH).toHaveLength(20)
    expect(new Set(PRIMARY_TEETH).size).toBe(20)
  })

  it('exposes exactly five charting surfaces', () => {
    expect(SURFACE_KEYS).toEqual(['mesial', 'distal', 'occlusal', 'buccal', 'lingual'])
  })

  it('resolves the arch of every quadrant', () => {
    expect(getArch(18)).toBe('upper')
    expect(getArch(28)).toBe('upper')
    expect(getArch(48)).toBe('lower')
    expect(getArch(38)).toBe('lower')
    expect(getArch(55)).toBe('upper')
    expect(getArch(85)).toBe('lower')
  })

  it('points the mesial surface to the midline', () => {
    // Quadrants 1 and 4 are drawn on the left of the chart: the midline is on
    // the right of the drawn tooth.
    expect(getMesialSide(18)).toBe('right')
    expect(getMesialSide(11)).toBe('right')
    expect(getMesialSide(48)).toBe('right')
    expect(getMesialSide(41)).toBe('right')
    // Quadrants 2 and 3 are drawn on the right of the chart.
    expect(getMesialSide(21)).toBe('left')
    expect(getMesialSide(28)).toBe('left')
    expect(getMesialSide(31)).toBe('left')
    expect(getMesialSide(38)).toBe('left')
  })

  it('resolves the quadrant of permanent teeth only', () => {
    expect(getQuadrant(16)).toBe(1)
    expect(getQuadrant(26)).toBe(2)
    expect(getQuadrant(36)).toBe(3)
    expect(getQuadrant(46)).toBe(4)
    expect(getQuadrant(55)).toBeNull()
  })

  it('resolves the side of the mouth', () => {
    expect(getSide(18)).toBe('right')
    expect(getSide(28)).toBe('left')
    expect(getSide(48)).toBe('right')
    expect(getSide(38)).toBe('left')
  })

  it('classifies every tooth', () => {
    expect(getToothClass(11)).toBe('centralIncisor')
    expect(getToothClass(12)).toBe('lateralIncisor')
    expect(getToothClass(13)).toBe('canine')
    expect(getToothClass(14)).toBe('firstPremolar')
    expect(getToothClass(15)).toBe('secondPremolar')
    expect(getToothClass(16)).toBe('firstMolar')
    expect(getToothClass(17)).toBe('secondMolar')
    expect(getToothClass(18)).toBe('thirdMolar')
  })

  it('maps every permanent tooth to a localized name key', () => {
    for (const tooth of PERMANENT_TEETH) {
      expect(getToothNameKey(tooth)).toBeTruthy()
    }
    expect(getToothNameKey(18)).toBe('thirdMolar')
    expect(getToothNameKey(31)).toBe('centralIncisor')
  })

  it('detects the anterior teeth', () => {
    expect(isAnterior(11)).toBe(true)
    expect(isAnterior(13)).toBe(true)
    expect(isAnterior(14)).toBe(false)
    expect(isAnterior(16)).toBe(false)
  })

  it('names the surfaces with the clinically correct term', () => {
    expect(getSurfaceNaming(11)).toEqual({
      occlusal: 'incisal',
      buccal: 'facial',
      lingual: 'palatal',
    })
    expect(getSurfaceNaming(16)).toEqual({
      occlusal: 'occlusal',
      buccal: 'buccal',
      lingual: 'palatal',
    })
    expect(getSurfaceNaming(36)).toEqual({
      occlusal: 'occlusal',
      buccal: 'buccal',
      lingual: 'lingual',
    })
  })
})
