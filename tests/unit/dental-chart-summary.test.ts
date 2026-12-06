import { describe, it, expect } from 'vitest'
import {
  aggregateToothStates,
  computeChartSummary,
  getCurrentEntry,
  getEntrySurfaces,
  orderConditions,
  type ChartEntryLike,
} from '@/lib/dental/chart-summary'

function entry(overrides: Partial<ChartEntryLike> & { toothNumber: number }): ChartEntryLike {
  return {
    id: `e${overrides.toothNumber}-${Math.random().toString(36).slice(2, 8)}`,
    condition: 'CARIES',
    severity: 'MILD',
    mesial: false,
    distal: false,
    occlusal: false,
    buccal: false,
    lingual: false,
    diagnosedDate: '2026-01-01T00:00:00.000Z',
    resolvedDate: null,
    ...overrides,
  }
}

describe('current entry of a tooth', () => {
  it('returns null for a tooth without entries', () => {
    expect(getCurrentEntry([])).toBeNull()
  })

  it('prefers the most recent active entry', () => {
    const entries = [
      entry({ toothNumber: 16, condition: 'CARIES', diagnosedDate: '2026-01-01T00:00:00.000Z' }),
      entry({
        toothNumber: 16,
        condition: 'FILLED',
        diagnosedDate: '2026-02-01T00:00:00.000Z',
      }),
      entry({
        toothNumber: 16,
        condition: 'CROWN',
        diagnosedDate: '2026-01-15T00:00:00.000Z',
        resolvedDate: '2026-01-20T00:00:00.000Z',
      }),
    ]

    expect(getCurrentEntry(entries)?.condition).toBe('FILLED')
  })

  it('falls back to the most recent resolved entry', () => {
    const entries = [
      entry({
        toothNumber: 16,
        condition: 'EXTRACTION',
        diagnosedDate: '2026-03-01T00:00:00.000Z',
        resolvedDate: '2026-03-02T00:00:00.000Z',
      }),
    ]

    expect(getCurrentEntry(entries)?.condition).toBe('EXTRACTION')
  })
})

describe('surface aggregation', () => {
  it('reads the flagged surfaces of an entry', () => {
    expect(
      getEntrySurfaces(
        entry({ toothNumber: 16, mesial: true, occlusal: true, lingual: false, buccal: true })
      )
    ).toEqual(['mesial', 'occlusal', 'buccal'])
  })

  it('unions the surfaces of every active finding', () => {
    const states = aggregateToothStates([
      entry({ toothNumber: 16, condition: 'CARIES', mesial: true }),
      entry({
        toothNumber: 16,
        condition: 'FILLED',
        diagnosedDate: '2026-02-01T00:00:00.000Z',
        occlusal: true,
      }),
    ])

    expect(states[16].surfaces).toEqual(['mesial', 'occlusal'])
  })
})

describe('condition ordering', () => {
  it('ranks the conditions by clinical significance', () => {
    expect(orderConditions(['FILLED', 'CARIES', 'MISSING'])).toEqual([
      'MISSING',
      'CARIES',
      'FILLED',
    ])
  })

  it('removes duplicates', () => {
    expect(orderConditions(['CARIES', 'CARIES'])).toEqual(['CARIES'])
  })
})

describe('chart summary', () => {
  it('reports an empty chart as a full dentition', () => {
    const summary = computeChartSummary(aggregateToothStates([]))
    expect(summary.totalTeeth).toBe(32)
    expect(summary.presentTeeth).toBe(32)
    expect(summary.absentTeeth).toBe(0)
    expect(summary.decayedTeeth).toBe(0)
    expect(summary.filledTeeth).toBe(0)
    expect(summary.affectedTeeth).toBe(0)
    expect(summary.primaryTeeth).toBe(0)
    expect(summary.dmft.dmft).toBe(0)
  })

  it('counts findings on deciduous teeth apart, without touching the WHO index', () => {
    const states = aggregateToothStates([
      entry({ toothNumber: 16, condition: 'CARIES', occlusal: true }),
      entry({ toothNumber: 54, condition: 'CARIES', occlusal: true }),
      entry({ toothNumber: 64, condition: 'FILLED', occlusal: true }),
    ])

    const summary = computeChartSummary(states)
    // The deciduous findings are reported...
    expect(summary.primaryTeeth).toBe(2)
    // ...but they do not enter the index, which covers permanent teeth only.
    expect(summary.dmft.decayed).toBe(1)
    expect(summary.dmft.filled).toBe(0)
    expect(summary.totalTeeth).toBe(32)
  })

  it('counts a tooth once even with several entries (regression)', () => {
    // Two caries findings recorded on the same tooth must count as one tooth.
    const states = aggregateToothStates([
      entry({ toothNumber: 16, condition: 'CARIES', occlusal: true }),
      entry({
        toothNumber: 16,
        condition: 'CARIES',
        diagnosedDate: '2026-02-01T00:00:00.000Z',
        mesial: true,
      }),
    ])

    const summary = computeChartSummary(states)
    expect(summary.decayedTeeth).toBe(1)
    expect(summary.affectedTeeth).toBe(1)
    expect(summary.presentTeeth).toBe(32)
  })

  it('subtracts a missing tooth once (regression)', () => {
    const states = aggregateToothStates([
      entry({ toothNumber: 16, condition: 'EXTRACTION' }),
      entry({
        toothNumber: 16,
        condition: 'CARIES',
        diagnosedDate: '2026-02-01T00:00:00.000Z',
      }),
    ])

    const summary = computeChartSummary(states)
    expect(summary.absentTeeth).toBe(1)
    expect(summary.presentTeeth).toBe(31)
  })

  it('counts the crowns, implants and root canals separately', () => {
    const states = aggregateToothStates([
      entry({ toothNumber: 11, condition: 'CROWN' }),
      entry({ toothNumber: 21, condition: 'IMPLANT' }),
      entry({ toothNumber: 22, condition: 'ROOT_CANAL' }),
      entry({ toothNumber: 23, condition: 'FILLED' }),
      entry({ toothNumber: 24, condition: 'CARIES' }),
    ])

    const summary = computeChartSummary(states)
    expect(summary.crownedTeeth).toBe(1)
    expect(summary.implantTeeth).toBe(1)
    expect(summary.rootCanalTeeth).toBe(1)
    expect(summary.filledTeeth).toBe(1)
    expect(summary.decayedTeeth).toBe(1)
    expect(summary.affectedTeeth).toBe(5)
    // An implant is present in the mouth, so the tooth is not counted as absent.
    expect(summary.presentTeeth).toBe(32)
    // ... but the natural tooth is gone, so the DMFT counts it as missing.
    expect(summary.dmft.missing).toBe(1)
    expect(summary.dmft.dmft).toBe(3)
  })

  it('excludes the third molars from the DMFT but keeps them in the totals', () => {
    const states = aggregateToothStates([
      entry({ toothNumber: 18, condition: 'CARIES' }),
      entry({ toothNumber: 16, condition: 'CARIES' }),
    ])

    const summary = computeChartSummary(states)
    expect(summary.decayedTeeth).toBe(2)
    expect(summary.dmft.decayed).toBe(1)
    expect(summary.dmftWithThirdMolars.decayed).toBe(2)
    expect(summary.dmft.teethExamined).toBe(28)
    expect(summary.dmftWithThirdMolars.teethExamined).toBe(32)
  })
})
