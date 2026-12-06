// @ts-nocheck
/**
 * Every condition the chart offers needs a colour.
 *
 * ABSCESS and PERIODONTAL were in the condition list but had no swatch and
 * no fill: the legend showed them without a square and a tooth charted with
 * them came out green, like a healthy one.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { CONDITION_SWATCH, CONDITION_FILL } from '@/components/dental-chart/tooth-anatomy'

const ROOT = join(__dirname, '..', '..')
const chartSource = readFileSync(
  join(ROOT, 'components', 'dental-chart', 'dental-chart.tsx'),
  'utf8'
)

/** The conditions the chart offers, as declared in the component. */
const TOOTH_CONDITIONS = (() => {
  const block = chartSource.match(/const TOOTH_CONDITIONS = \[([\s\S]*?)\]/)
  if (!block) throw new Error('TOOTH_CONDITIONS not found')
  return [...block[1].matchAll(/'([A-Z_]+)'/g)].map((match) => match[1])
})()

describe('the chart colours every condition', () => {
  it('offers the conditions the schema knows', () => {
    expect(TOOTH_CONDITIONS.length).toBeGreaterThan(10)
    expect(TOOTH_CONDITIONS).toContain('ABSCESS')
    expect(TOOTH_CONDITIONS).toContain('PERIODONTAL')
  })

  it('has a legend swatch for each of them', () => {
    const missing = TOOTH_CONDITIONS.filter((condition) => !CONDITION_SWATCH[condition])
    expect(missing).toEqual([])
  })

  it('has a fill for each of them', () => {
    const missing = TOOTH_CONDITIONS.filter((condition) => !CONDITION_FILL[condition])
    expect(missing).toEqual([])
  })

  it('uses a literal Tailwind colour, so the compiler picks it up', () => {
    for (const condition of TOOTH_CONDITIONS) {
      expect(CONDITION_SWATCH[condition]).toMatch(/^bg-[a-z]+-\d{3}$/)
      expect(CONDITION_FILL[condition]).toMatch(/^fill-[a-z]+-\d{3}$/)
    }
  })

  it('does not leave a condition without a colour of its own', () => {
    expect(CONDITION_SWATCH.ABSCESS).toBeDefined()
    expect(CONDITION_SWATCH.PERIODONTAL).toBeDefined()
    expect(CONDITION_SWATCH.ABSCESS).not.toBe(CONDITION_SWATCH.HEALTHY)
    expect(CONDITION_SWATCH.PERIODONTAL).not.toBe(CONDITION_SWATCH.HEALTHY)
  })
})
