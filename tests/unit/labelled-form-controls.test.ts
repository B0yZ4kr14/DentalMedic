// @ts-nocheck
/**
 * Regression guard for the labels of the form.
 *
 * A label has to point at the control it names. The gender and the blood
 * group of a patient are selects: the label was drawn next to them, but the
 * control had no id, so the label pointed at nothing. A select with no
 * accessible name is announced as an empty combo box by a screen reader, and
 * the label cannot be clicked to reach it either.
 *
 * The same held in the dialog of the dental chart, for the condition and the
 * severity.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..', '..')

function source(...parts: string[]) {
  return readFileSync(join(ROOT, ...parts), 'utf8')
}

describe('labelled form controls', () => {
  const forms = [
    ['app', '(dashboard)', 'patients', 'new', 'page.tsx'],
    ['app', '(dashboard)', 'patients', '[id]', 'edit', 'page.tsx'],
  ]

  for (const parts of forms) {
    it(`every label of ${parts.join('/')} points at a control that exists`, () => {
      const code = source(...parts)
      const labels = [...code.matchAll(/<Label[^>]*htmlFor="([^"]+)"/g)].map((match) => match[1])

      expect(labels.length).toBeGreaterThan(0)

      for (const id of labels) {
        expect(code, `no control with id="${id}"`).toMatch(new RegExp(`id="${id}"`))
      }
    })

    it(`the selects of ${parts.join('/')} carry an id`, () => {
      const code = source(...parts)
      const triggers = [...code.matchAll(/<SelectTrigger([^>]*)>/g)].map((match) => match[1])

      expect(triggers.length).toBeGreaterThan(0)

      for (const trigger of triggers) {
        expect(trigger, 'a SelectTrigger without an id').toMatch(/\bid\s*=/)
      }
    })
  }

  it('the condition and the severity of the chart have a name', () => {
    const code = source('components', 'dental-chart', 'dental-chart.tsx')

    expect(code).toContain('htmlFor={conditionFieldId}')
    expect(code).toContain('id={conditionFieldId}')
    expect(code).toContain('htmlFor={severityFieldId}')
    expect(code).toContain('id={severityFieldId}')
    expect(code).toContain('htmlFor={notesFieldId}')
    expect(code).toContain('id={notesFieldId}')
  })
})
