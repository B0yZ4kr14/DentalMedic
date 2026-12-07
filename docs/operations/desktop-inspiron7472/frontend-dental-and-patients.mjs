#!/usr/bin/env node
/**
 * The dental chart and the patient registration, driven through the screen.
 *
 * Two chains are checked end to end:
 *
 *   - The chart: the tab opens, the dentition is drawn, the legend and the
 *     summary are there, the notation switch changes the labels, and a tooth
 *     marked in the dialog is painted and counted.
 *   - The registration: the form has every field, the two selects can be
 *     reached by their accessible name, the record is created, it is found
 *     again through the list search, and the edit form keeps what it is given.
 *
 * Usage:
 *   node docs/operations/desktop-inspiron7472/frontend-dental-and-patients.mjs \
 *     --base http://localhost:3000 --out /tmp/frontend-dental-patients.json
 *
 * Requires the app running (npm run start) and a migrated, seeded database.
 */

import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const BASE = arg('base', process.env.SWEEP_BASE_URL || 'http://localhost:3000')
const OUT = arg('out', process.env.SWEEP_OUT || '/tmp/frontend-dental-patients.json')
const ADMIN = {
  email: process.env.SWEEP_ADMIN_EMAIL || 'admin@demo-dental.com',
  password: process.env.SWEEP_ADMIN_PASSWORD || 'Admin@123',
}

const results = []
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${name} — ${detail}`)
}

/**
 * Clicks a control until it holds the state that was asked for.
 *
 * A click that lands before the page takes over is lost, so the click is
 * repeated while the state does not change.
 */
async function toggle(locator, attribute, wanted) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await locator.click()
    try {
      await locator.waitFor({ state: 'attached', timeout: 500 })
      const value = await locator.getAttribute(attribute)
      if (value === wanted) return true
    } catch {
      // Not there yet: click again.
    }
  }
  return (await locator.getAttribute(attribute)) === wanted
}

async function main() {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    extraHTTPHeaders: { 'x-forwarded-for': '10.99.6.6' },
  })
  const page = await context.newPage()

  const consoleErrors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200))
  })
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${String(err).slice(0, 200)}`))

  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.getByLabel(/email/i).fill(ADMIN.email)
  await page.getByLabel(/password/i).fill(ADMIN.password)
  await page.getByRole('button', { name: /sign in|login/i }).click()
  await page.waitForURL(/.*(?:dashboard|onboarding)/, { timeout: 20000 })

  // =========================================================================
  // The dental chart
  // =========================================================================
  const patientsResponse = await page.request.get(`${BASE}/api/patients?limit=1`)
  const patient = ((await patientsResponse.json()).patients ?? [])[0]

  await page.goto(`${BASE}/patients/${patient.id}`, { waitUntil: 'domcontentloaded' })
  const chartTab = page.getByRole('tab', { name: 'Dental Chart' })
  // The tabs are drawn by React: count them only once they are there.
  await chartTab.waitFor({ state: 'visible', timeout: 15000 })
  const tabPresent = (await chartTab.count()) > 0
  await chartTab.click()
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
  await sleep(600)

  const teeth = await page.locator('[data-testid^="tooth-anatomy-"]').count()
  const keyTeeth = await Promise.all(
    [16, 26, 36, 46, 11, 21].map((n) => page.locator(`[data-testid="tooth-anatomy-${n}"]`).count())
  )
  record(
    'the chart draws the permanent dentition',
    tabPresent && teeth >= 32 && keyTeeth.every((c) => c === 1),
    `${teeth} teeth drawn; 16/26/36/46/11/21 present: ${keyTeeth.join('/')}`
  )

  const chartText = await page.locator('body').innerText()
  const legendConditions = [
    'Healthy',
    'Caries',
    'Filled',
    'Crown',
    'Bridge',
    'Implant',
    'Root Canal',
    'Extraction',
    'Missing',
    'Fractured',
    'Sensitive',
    'Mobility',
    'Abscess',
    'Periodontal',
  ]
  const missingLegend = legendConditions.filter((c) => !chartText.includes(c))
  record(
    'the legend lists every condition',
    missingLegend.length === 0,
    missingLegend.length === 0 ? 'all 14 conditions' : `missing: ${missingLegend.join(', ')}`
  )

  const summaryLabels = ['Present Teeth', 'Caries', 'Filled', 'Missing']
  const missingSummary = summaryLabels.filter((c) => !chartText.includes(c))
  const dmftPresent = chartText.includes('DMFT index')
  record(
    'the summary and the DMFT index are shown',
    missingSummary.length === 0 && dmftPresent,
    `summary missing: ${missingSummary.join(', ') || 'none'}; DMFT card: ${dmftPresent}`
  )

  // The notation switch: FDI is two digits, Universal is the ADA number,
  // Palmer carries the quadrant. Tooth 16 is the one to follow.
  const notation = page.getByLabel('Notation')
  await notation.waitFor({ state: 'visible', timeout: 10000 })
  const notationPresent = (await notation.count()) > 0
  const labelFor = async (system) => {
    await notation.click()
    await page.getByRole('option', { name: new RegExp(system, 'i') }).click()
    await sleep(400)
    return (await page.getByRole('button', { name: 'Tooth 16' }).innerText()).trim()
  }
  const universalLabel = notationPresent ? await labelFor('Universal') : null
  const palmerLabel = notationPresent ? await labelFor('Palmer') : null
  await notation.click()
  await page.getByRole('option', { name: /FDI/ }).click()
  await sleep(300)
  const fdiLabel = (await page.getByRole('button', { name: 'Tooth 16' }).innerText()).trim()
  record(
    'the notation switch renumbers the teeth',
    notationPresent && universalLabel === '3' && palmerLabel === 'UR-6' && fdiLabel === '16',
    `FDI "${fdiLabel}", Universal "${universalLabel}", Palmer "${palmerLabel}" (16 is the upper right first molar)`
  )

  // Marking a tooth: the dialog, the surfaces, and what the chart does with it.
  const before = await page.locator('[data-testid^="tooth-anatomy-"]').count()
  const cariesBefore = Number(
    (await page.locator('text=Caries').first().locator('xpath=..').innerText())
      .replace(/\D/g, '')
      .slice(0, 3) || '0'
  )
  await page.getByRole('button', { name: 'Tooth 36' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.waitFor({ state: 'visible', timeout: 10000 })
  const faces = await dialog.getByRole('checkbox').count()
  record(
    'the tooth dialog offers the five surfaces',
    faces === 5,
    `${faces} surfaces in the picker (${['mesial', 'distal', 'occlusal', 'buccal', 'lingual'].join(', ')})`
  )

  await dialog.getByRole('combobox', { name: 'Condition' }).click()
  await page.getByRole('option', { name: 'Caries' }).click()
  await dialog.getByRole('combobox', { name: 'Severity' }).click()
  await page.getByRole('option', { name: 'Moderate' }).click()
  const mesial = dialog.getByRole('button', { name: 'Mesial' })
  const mesialPressed = await toggle(mesial, 'aria-pressed', 'true')
  const mesialOnTooth = await dialog
    .getByRole('checkbox', { name: 'Mesial' })
    .getAttribute('aria-checked')
  await dialog.getByLabel('Notes').fill('Validação do odontograma')
  await dialog.getByRole('button', { name: 'Save Changes' }).click()
  await dialog.waitFor({ state: 'hidden', timeout: 15000 })

  // The chart reloads its entries after the dialog closes, so the painting is
  // waited for rather than read at once.
  let painted = 0
  for (let attempt = 0; attempt < 25 && painted === 0; attempt += 1) {
    painted = await page.locator('[data-testid="tooth-anatomy-36"] .fill-red-500').count()
    if (painted === 0) await sleep(400)
  }
  const after = await page.locator('[data-testid^="tooth-anatomy-"]').count()
  const chartAfter = await page.locator('body').innerText()
  const dmftDecayed = /(\d+)\s*\n?\s*Decayed \(D\)/.exec(chartAfter)?.[1] ?? null
  record(
    'a marked tooth is painted and counted',
    mesialPressed &&
      mesialOnTooth === 'true' &&
      painted >= 1 &&
      after === before &&
      Number(dmftDecayed) >= 1,
    `mesial pressed=${mesialPressed}, on tooth=${mesialOnTooth}, red surfaces=${painted}, teeth still ${after}, DMFT decayed=${dmftDecayed}`
  )

  // The finding survives a reload.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('tab', { name: 'Dental Chart' }).click()
  await sleep(1200)
  const paintedAfterReload = await page
    .locator('[data-testid="tooth-anatomy-36"] .fill-red-500')
    .count()
  record(
    'the finding is still on the chart after a reload',
    paintedAfterReload >= 1,
    `${paintedAfterReload} red surfaces on tooth 36`
  )

  // =========================================================================
  // The patient registration
  // =========================================================================
  const suffix = String(Date.now() % 100000).padStart(5, '0')
  const lastName = `Validacao ${suffix}`
  const phone = `98765${suffix}`

  await page.goto(`${BASE}/patients/new`, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
  await sleep(400)

  const fields = [
    ['First Name *', 'textbox'],
    ['Last Name *', 'textbox'],
    ['Gender', 'combobox'],
    ['Date of Birth', 'textbox'],
    ['Blood Group', 'combobox'],
    ['Phone *', 'textbox'],
    ['Email', 'textbox'],
    ['Address', 'textbox'],
    ['City', 'textbox'],
    ['State', 'combobox'],
    ['Pincode', 'textbox'],
  ]
  const absent = []
  for (const [label, role] of fields) {
    if ((await page.getByLabel(label, { exact: true }).count()) === 0) absent.push(label)
    else if ((await page.getByRole(role, { name: label, exact: true }).count()) === 0)
      absent.push(`${label} (not a ${role})`)
  }
  record(
    'the registration form has every field, reachable by name',
    absent.length === 0,
    absent.length === 0 ? `${fields.length} fields checked` : `problems: ${absent.join(', ')}`
  )

  await page.getByLabel('First Name *').fill('Carla')
  await page.getByLabel('Last Name *').fill(lastName)
  await page.getByRole('combobox', { name: 'Gender', exact: true }).click()
  await page.getByRole('option', { name: 'Female', exact: true }).click()
  await page.getByRole('combobox', { name: 'Blood Group', exact: true }).click()
  await page.getByRole('option', { name: 'O+', exact: true }).click()
  await page.getByLabel('Phone *').fill(phone)
  await page.getByLabel('Email').fill(`carla.${suffix}@example.invalid`)
  await page.getByLabel('Address').fill('Rua das Flores, 42')
  await page.getByLabel('City').fill('Chennai')
  await page.getByRole('combobox', { name: 'State', exact: true }).click()
  await page.getByRole('option', { name: 'Tamil Nadu' }).click()
  await page.getByLabel('Pincode').fill('600002')

  await page.getByRole('button', { name: 'Create Patient' }).click()

  let created = null
  for (let attempt = 0; attempt < 15 && !created; attempt += 1) {
    await sleep(1000)
    const response = await page.request.get(
      `${BASE}/api/patients?search=${encodeURIComponent(lastName)}`
    )
    const found = (await response.json()).patients ?? []
    if (found.length > 0) created = found[0]
  }
  // The list does not carry every field of the record, so the fields are read
  // from the detail — the same place the edit form reads them from.
  let detailRecord = {}
  if (created) {
    detailRecord =
      (await (await page.request.get(`${BASE}/api/patients/${created.id}`)).json()).patient ?? {}
  }
  record(
    'the patient is created with what the form was given',
    created !== null &&
      created.firstName === 'Carla' &&
      created.gender === 'FEMALE' &&
      created.bloodGroup === 'O_POSITIVE' &&
      created.phone === phone &&
      detailRecord.state === 'Tamil Nadu' &&
      detailRecord.city === 'Chennai',
    created
      ? `${created.firstName} ${created.lastName}, ${created.gender}, ${created.bloodGroup}, ${created.phone}, ${detailRecord.city}/${detailRecord.state}`
      : 'the record was not found within 15 seconds'
  )

  if (created) {
    // The list and its search: the search narrows the list down to the
    // patient, and clearing it brings the rest of the list back.
    await page.goto(`${BASE}/patients`, { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
    await sleep(500)
    const rowsBefore = await page.locator('tbody tr').count()
    const searchBox = page.getByPlaceholder(/search/i).first()
    await searchBox.fill(lastName)
    await sleep(1800)
    const rowsFiltered = await page.locator('tbody tr').count()
    const searchText = await page.locator('body').innerText()
    const foundInSearch = searchText.includes(lastName)
    await searchBox.fill('')
    await sleep(1800)
    const rowsAfterClear = await page.locator('tbody tr').count()
    record(
      'the list shows the patient and the search finds it',
      rowsBefore > 0 &&
        foundInSearch &&
        rowsFiltered === 1 &&
        rowsFiltered < rowsBefore &&
        rowsAfterClear === rowsBefore,
      `rows before=${rowsBefore}, filtered=${rowsFiltered} (patient found: ${foundInSearch}), after clearing=${rowsAfterClear}`
    )

    // The tabs of the record.
    await page.goto(`${BASE}/patients/${created.id}`, { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
    await sleep(400)
    const tabs = ['Overview', 'Dental Chart', 'Timeline', 'Documents', 'Appointments', 'Treatments']
    const missingTabs = []
    for (const name of tabs) {
      if ((await page.getByRole('tab', { name }).count()) === 0) missingTabs.push(name)
    }
    let tabsSwitch = false
    if (missingTabs.length === 0) {
      await page.getByRole('tab', { name: 'Treatments' }).click()
      await sleep(600)
      tabsSwitch =
        (await page.getByRole('tab', { name: 'Treatments' }).getAttribute('aria-selected')) ===
        'true'
    }
    record(
      'the record has every tab and they switch',
      missingTabs.length === 0 && tabsSwitch,
      missingTabs.length === 0
        ? `${tabs.length} tabs, switch works`
        : `missing: ${missingTabs.join(', ')}`
    )

    // The edit form.
    await page.goto(`${BASE}/patients/${created.id}/edit`, { waitUntil: 'domcontentloaded' })
    const firstName = page.getByLabel('First Name *')
    await firstName.waitFor({ state: 'visible', timeout: 15000 })
    for (let attempt = 0; attempt < 15; attempt += 1) {
      if ((await firstName.inputValue()) !== '') break
      await sleep(1000)
    }
    const loadedValue = await firstName.inputValue()
    await page.getByLabel('Occupation').fill('Enfermeira')
    await page.getByRole('button', { name: 'Save Changes' }).click()
    await sleep(2500)
    const detail = await (await page.request.get(`${BASE}/api/patients/${created.id}`)).json()
    const record_ = detail.patient ?? {}
    record(
      'the edit form loads the record and keeps the change',
      loadedValue === 'Carla' && record_.occupation === 'Enfermeira',
      `loaded "${loadedValue}", occupation now "${record_.occupation ?? ''}"`
    )
  }

  record(
    'no console error while doing it all',
    consoleErrors.length === 0,
    consoleErrors.length === 0 ? 'the console stayed clean' : consoleErrors.slice(0, 3).join(' | ')
  )

  await browser.close()

  const summary = {
    total: results.length,
    passed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
  }
  writeFileSync(OUT, JSON.stringify({ base: BASE, summary, results }, null, 2))
  console.log(JSON.stringify(summary))
  console.log(`report: ${OUT}`)
  if (summary.failed > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
