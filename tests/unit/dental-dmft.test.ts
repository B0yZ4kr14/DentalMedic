import { describe, it, expect } from 'vitest'
import {
  computeDmft,
  getDmftCategory,
  getDmftStatus,
  getDmftStatusForConditions,
  type DmftToothState,
} from '@/lib/dental/dmft'
import { PERMANENT_TEETH } from '@/lib/dental/teeth'

/** Every permanent tooth, healthy, in the state the chart uses when nothing is recorded. */
function healthyDentition(): DmftToothState[] {
  return PERMANENT_TEETH.map((toothNumber) => ({ toothNumber, conditions: [] }))
}

describe('DMFT components', () => {
  it('maps a single condition to its component', () => {
    expect(getDmftStatus('CARIES')).toBe('D')
    expect(getDmftStatus('FILLED')).toBe('F')
    expect(getDmftStatus('MISSING')).toBe('M')
    expect(getDmftStatus('EXTRACTION')).toBe('M')
    expect(getDmftStatus('IMPLANT')).toBe('M')
  })

  it('leaves the conditions outside the index uncounted', () => {
    expect(getDmftStatus('HEALTHY')).toBeNull()
    expect(getDmftStatus('CROWN')).toBeNull()
    expect(getDmftStatus('ROOT_CANAL')).toBeNull()
    expect(getDmftStatus('BRIDGE')).toBeNull()
    expect(getDmftStatus('SENSITIVE')).toBeNull()
    expect(getDmftStatus('')).toBeNull()
  })

  it('gives precedence to missing over decayed over filled', () => {
    expect(getDmftStatusForConditions(['FILLED', 'CARIES'])).toBe('D')
    expect(getDmftStatusForConditions(['FILLED', 'CARIES', 'EXTRACTION'])).toBe('M')
    expect(getDmftStatusForConditions(['FILLED'])).toBe('F')
    expect(getDmftStatusForConditions(['HEALTHY'])).toBeNull()
    expect(getDmftStatusForConditions([])).toBeNull()
  })
})

describe('DMFT index', () => {
  it('reports a caries-free dentition', () => {
    const index = computeDmft(healthyDentition())
    expect(index.decayed).toBe(0)
    expect(index.missing).toBe(0)
    expect(index.filled).toBe(0)
    expect(index.dmft).toBe(0)
    expect(index.teethExamined).toBe(28)
    expect(index.category).toBe('none')
  })

  it('counts decayed, missing and filled teeth', () => {
    const teeth = healthyDentition().map((tooth) =>
      tooth.toothNumber === 16
        ? { toothNumber: tooth.toothNumber, conditions: ['CARIES'] }
        : tooth.toothNumber === 36
          ? { toothNumber: tooth.toothNumber, conditions: ['FILLED'] }
          : tooth.toothNumber === 46
            ? { toothNumber: tooth.toothNumber, conditions: ['EXTRACTION'] }
            : tooth
    )

    const index = computeDmft(teeth)
    expect(index.decayed).toBe(1)
    expect(index.filled).toBe(1)
    expect(index.missing).toBe(1)
    expect(index.dmft).toBe(3)
    expect(index.statuses[16]).toBe('D')
    expect(index.statuses[36]).toBe('F')
    expect(index.statuses[46]).toBe('M')
  })

  it('excludes the third molars by default and includes them on request', () => {
    const teeth = healthyDentition().map((tooth) =>
      tooth.toothNumber === 18 ? { toothNumber: tooth.toothNumber, conditions: ['CARIES'] } : tooth
    )

    expect(computeDmft(teeth).decayed).toBe(0)
    expect(computeDmft(teeth).teethExamined).toBe(28)

    const withThirdMolars = computeDmft(teeth, { includeThirdMolars: true })
    expect(withThirdMolars.decayed).toBe(1)
    expect(withThirdMolars.teethExamined).toBe(32)
  })

  it('splits the components per quadrant', () => {
    const teeth = healthyDentition().map((tooth) => {
      if (tooth.toothNumber === 16) return { toothNumber: 16, conditions: ['CARIES'] }
      if (tooth.toothNumber === 26) return { toothNumber: 26, conditions: ['CARIES'] }
      if (tooth.toothNumber === 35) return { toothNumber: 35, conditions: ['FILLED'] }
      return tooth
    })

    const index = computeDmft(teeth)
    expect(index.byQuadrant[1].decayed).toBe(1)
    expect(index.byQuadrant[2].decayed).toBe(1)
    expect(index.byQuadrant[3].filled).toBe(1)
    expect(index.byQuadrant[4].decayed).toBe(0)
    expect(index.byQuadrant[1].dmft).toBe(1)
    expect(index.byQuadrant[3].dmft).toBe(1)
    expect(index.byQuadrant[4].dmft).toBe(0)
  })

  it('counts a tooth only once even with several findings', () => {
    const teeth = healthyDentition().map((tooth) =>
      tooth.toothNumber === 16 ? { toothNumber: 16, conditions: ['CARIES', 'FILLED'] } : tooth
    )

    const index = computeDmft(teeth)
    expect(index.decayed).toBe(1)
    expect(index.filled).toBe(0)
    expect(index.dmft).toBe(1)
  })

  it('counts an implant as a missing natural tooth', () => {
    const teeth = healthyDentition().map((tooth) =>
      tooth.toothNumber === 46 ? { toothNumber: 46, conditions: ['IMPLANT'] } : tooth
    )

    const index = computeDmft(teeth)
    expect(index.missing).toBe(1)
    expect(index.filled).toBe(0)
  })

  it('bands the DMFT score', () => {
    expect(getDmftCategory(0)).toBe('none')
    expect(getDmftCategory(1)).toBe('low')
    expect(getDmftCategory(3)).toBe('low')
    expect(getDmftCategory(4)).toBe('moderate')
    expect(getDmftCategory(6)).toBe('moderate')
    expect(getDmftCategory(7)).toBe('high')
    expect(getDmftCategory(20)).toBe('high')
  })
})
