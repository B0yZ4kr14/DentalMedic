// @ts-nocheck
/**
 * The strings that used to be hardcoded in English are now in the catalogues.
 *
 * The breadcrumb is the sharpest case: it names every module in the app, so
 * a clinic running in Brazilian Portuguese still read "Patients > Details" at
 * the top of every page. These tests pin the labels to the catalogue and make
 * sure a route without a label cannot slip in unnoticed.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const repo = join(__dirname, '..', '..')
const LOCALES = ['en-US', 'en-IN', 'de-DE', 'pt-BR']

const catalogues = Object.fromEntries(
  LOCALES.map((locale) => [
    locale,
    JSON.parse(readFileSync(join(repo, 'messages', `${locale}.json`), 'utf8')),
  ])
)

function read(relative: string): string {
  return readFileSync(join(repo, relative), 'utf8')
}

/** Every directory segment that becomes part of a URL. */
function routeSegments(): string[] {
  const segments = new Set<string>()
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (!statSync(path).isDirectory()) continue
      walk(path)
    }
    // Only a directory that renders a page becomes part of the URL the
    // breadcrumb walks; API routes never show up in the trail.
    if (!readdirSync(dir).some((name) => name === 'page.tsx')) return
    const relative = dir.slice(join(repo, 'app').length + 1).split('/')
    for (const segment of relative) {
      if (!segment) continue
      if (segment.startsWith('(') && segment.endsWith(')')) continue // route group
      if (segment.startsWith('[')) continue // dynamic segment
      segments.add(segment)
    }
  }
  walk(join(repo, 'app'))
  return [...segments].sort()
}

describe('the breadcrumb labels live in the catalogue', () => {
  it('gives every locale the same labels', () => {
    const reference = Object.keys(catalogues['en-US'].breadcrumb.labels).sort()
    for (const locale of LOCALES) {
      expect(Object.keys(catalogues[locale].breadcrumb.labels).sort()).toEqual(reference)
    }
    expect(reference.length).toBeGreaterThan(50)
  })

  it('labels every route the app has a page for', () => {
    const labels = catalogues['en-US'].breadcrumb.labels
    const unlabelled = routeSegments().filter((segment) => !(segment in labels))
    expect(unlabelled).toEqual([])
  })

  it('translates the labels into Portuguese', () => {
    const pt = catalogues['pt-BR'].breadcrumb
    expect(pt.details).toBe('Detalhes')
    expect(pt.labels.patients).toBe('Pacientes')
    expect(pt.labels.appointments).toBe('Consultas')
    expect(pt.labels['pre-auth']).toBe('Pré-autorizações')
    expect(pt.labels['payment-plans']).toBe('Planos de pagamento')
  })

  it('translates the labels into German', () => {
    const de = catalogues['de-DE'].breadcrumb
    expect(de.labels.patients).toBe('Patienten')
    expect(de.labels.appointments).toBe('Termine')
    expect(de.labels.settings).toBe('Einstellungen')
  })

  it('leaves no label in English where Portuguese has a word for it', () => {
    const en = catalogues['en-US'].breadcrumb.labels
    const pt = catalogues['pt-BR'].breadcrumb.labels
    // CRM and Feedback are the same word in Portuguese.
    const allowed = new Set(['crm', 'feedback'])
    const untranslated = Object.keys(en).filter((key) => !allowed.has(key) && en[key] === pt[key])
    expect(untranslated).toEqual([])
  })
})

describe('the shared chrome strings live in the catalogue', () => {
  it('translates the dialog close label, the export menu and the portal nav', () => {
    const pt = catalogues['pt-BR']
    expect(pt.common.actions.close).toBe('Fechar')
    expect(pt.common.export.csv).toBe('Exportar como CSV')
    expect(pt.common.export.rowsExported).toBe('{count} linhas exportadas como {format}')
    expect(pt.common.filters.fromDate).toBe('Data inicial')
    expect(pt.portal.nav.records).toBe('Prontuário')
    expect(pt.portal.uploadPhoto.previewAlt).toBe('Pré-visualização')
    expect(pt.clinical.chart.dialog.surfacesLabel).toBe('Faces afetadas')
    expect(pt.billing.dashboard.loadFailed).toBe('Falha ao carregar o resumo')
  })

  it('keeps the placeholders of the export message', () => {
    const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    const en = catalogues['en-US'].common.export.rowsExported
    for (const locale of LOCALES) {
      expect(names(catalogues[locale].common.export.rowsExported)).toEqual(names(en))
    }
  })
})

describe('the hardcoded English strings cannot come back', () => {
  it('has no route label table in the breadcrumb', () => {
    const source = read('components/ui/breadcrumb.tsx')
    expect(source).not.toContain('ROUTE_LABELS')
    expect(source).not.toContain("'Details'")
    expect(source).toContain("useTranslations('breadcrumb')")
  })

  it('has no English close label in the dialog', () => {
    const source = read('components/ui/dialog.tsx')
    expect(source).not.toContain('>Close<')
    expect(source).toContain("useTranslations('common.actions')")
  })

  it('has no English export labels in the export menu', () => {
    const source = read('components/ui/export-menu.tsx')
    expect(source).not.toContain('Export as CSV')
    expect(source).not.toContain('Export as Excel')
    expect(source).not.toContain('Nothing to export')
    expect(source).toContain("useTranslations('common.export')")
  })

  it('has no English nav labels in the patient portal shell', () => {
    const source = read('components/portal/portal-shell.tsx')
    expect(source).not.toContain("label: 'Dashboard'")
    expect(source).not.toContain("label: 'Book Appointment'")
    expect(source).toContain("useTranslations('portal.nav')")
  })

  it('has no English date placeholders or aria labels in the pages', () => {
    expect(read('app/(dashboard)/billing/invoices/page.tsx')).not.toContain(
      'placeholder="From Date"'
    )
    expect(read('app/(dashboard)/treatments/page.tsx')).not.toContain('placeholder="To Date"')
    expect(read('app/(dashboard)/inventory/reports/page.tsx')).not.toContain('aria-label="Tabs"')
    expect(read('app/portal/(secure)/upload-photo/page.tsx')).not.toContain('alt="Preview"')
    expect(read('components/dental-chart/tooth-anatomy.tsx')).not.toContain('aria-label="Surfaces"')
  })
})
