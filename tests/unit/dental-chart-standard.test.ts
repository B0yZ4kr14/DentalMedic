// @ts-nocheck
/**
 * Regression guard for the standard odontogram.
 *
 * The app used to carry a second, older odontogram under
 * `components/treatments/` — a plain grid of buttons that read a shape the
 * dental-chart API never returned (a comma-joined `surfaces` string instead of
 * the five surface columns) and offered a condition the database enum does not
 * have (`EXTRACTION_NEEDED`). Two odontograms meant two ways to read a mouth.
 *
 * The odontogram is now one implementation: `components/dental-chart/` — the
 * chart on the patient record and the picker in the treatment editor share the
 * anatomy, the numbering and the condition colours.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..', '..')

describe('standard odontogram', () => {
  it('has no second odontogram implementation', () => {
    expect(existsSync(join(ROOT, 'components', 'treatments', 'dental-chart.tsx'))).toBe(false)
  })

  it('ships the picker next to the chart', () => {
    expect(existsSync(join(ROOT, 'components', 'dental-chart', 'tooth-picker.tsx'))).toBe(true)
    expect(existsSync(join(ROOT, 'components', 'dental-chart', 'dental-chart.tsx'))).toBe(true)
  })

  it('exports both from the dental-chart barrel', () => {
    const barrel = readFileSync(join(ROOT, 'components', 'dental-chart', 'index.ts'), 'utf8')
    expect(barrel).toContain("export { DentalChart } from './dental-chart'")
    expect(barrel).toContain("export { ToothPicker } from './tooth-picker'")
  })

  it('points the treatment editor at the standard picker', () => {
    const editor = readFileSync(
      join(ROOT, 'components', 'treatments', 'treatment-editor.tsx'),
      'utf8'
    )
    expect(editor).toContain("import { ToothPicker } from '@/components/dental-chart'")
    expect(editor).not.toContain('@/components/treatments/dental-chart')
    expect(editor).toContain('<ToothPicker')
  })

  it('keeps the picker on the standard data source and anatomy', () => {
    const picker = readFileSync(
      join(ROOT, 'components', 'dental-chart', 'tooth-picker.tsx'),
      'utf8'
    )
    expect(picker).toContain('/api/dental-chart?patientId=')
    expect(picker).toContain('<ToothAnatomy')
    expect(picker).toContain('aggregateToothStates')
  })

  it('no longer mentions the condition that the database enum does not have', () => {
    const picker = readFileSync(
      join(ROOT, 'components', 'dental-chart', 'tooth-picker.tsx'),
      'utf8'
    )
    expect(picker).not.toContain('EXTRACTION_NEEDED')
  })
})
