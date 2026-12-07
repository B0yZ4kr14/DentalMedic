#!/usr/bin/env node
/**
 * Settings scenarios — does the interface reflect what the clinic configured?
 *
 * Every scenario changes a setting the way a clinic administrator would
 * (through the settings API), then loads the page that shows it and looks for
 * the consequence in the rendered interface. The original settings are put
 * back at the end, so the script can be run against a disposable database.
 *
 * Usage:
 *   node docs/operations/desktop-inspiron7472/frontend-settings.mjs \
 *     --base http://localhost:3000 --out /tmp/frontend-settings.json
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
const OUT = arg('out', process.env.SWEEP_OUT || '/tmp/frontend-settings.json')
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

async function main() {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-forwarded-for': '10.99.7.7' },
  })
  const page = await context.newPage()

  // --- sign in --------------------------------------------------------------
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.getByLabel(/email/i).fill(ADMIN.email)
  await page.getByLabel(/password/i).fill(ADMIN.password)
  await page.getByRole('button', { name: /sign in|login/i }).click()
  await page.waitForURL(/.*(?:dashboard|onboarding)/, { timeout: 20000 })

  const clinicRes = await page.request.get(`${BASE}/api/settings/clinic`)
  const original = (await clinicRes.json()).data

  /** Apply a partial settings change, keeping the fields the API requires. */
  async function setClinic(changes) {
    const res = await page.request.post(`${BASE}/api/settings/clinic`, {
      data: {
        name: original.name,
        phone: original.phone,
        address: original.address,
        city: original.city,
        state: original.state,
        pincode: original.pincode,
        ...changes,
      },
    })
    if (!res.ok()) {
      throw new Error(`settings/clinic ${res.status()}: ${JSON.stringify(await res.json())}`)
    }
  }

  const bodyText = async (url) => {
    await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
    await sleep(400)
    return page.locator('body').innerText()
  }

  // =========================================================================
  // 1. Language — the whole interface follows the clinic's locale
  // =========================================================================
  for (const [locale, marker] of [
    ['pt-BR', 'Visão geral'],
    ['de-DE', 'Übersicht'],
    ['en-US', 'Overview'],
  ]) {
    await setClinic({ locale })
    const text = await bodyText('/dashboard')
    const lang = await page.getAttribute('html', 'lang')
    // The sidebar renders its section titles in upper case, so the comparison
    // has to ignore case.
    const found = new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(text)
    record(
      `locale ${locale}`,
      found && lang === locale,
      `html lang="${lang}"; marker "${marker}" ${found ? 'found' : 'NOT found'}`
    )
  }
  await setClinic({ locale: original.locale })

  // =========================================================================
  // 2. Currency — amounts are shown in the clinic's currency
  // =========================================================================
  for (const [currency, symbol] of [
    ['EUR', '€'],
    ['BRL', 'R$'],
    ['INR', '₹'],
  ]) {
    await setClinic({ currency })
    const text = await bodyText('/dashboard')
    record(
      `currency ${currency}`,
      text.includes(symbol),
      `dashboard shows "${symbol}": ${text.includes(symbol) ? 'yes' : 'no'}`
    )
  }
  await setClinic({ currency: original.currency })

  // =========================================================================
  // 3. Country — the region list follows the clinic's country
  // =========================================================================
  const stateControl = async () => {
    const combobox = page.getByRole('combobox', { name: /state|province|regi[oã]o/i })
    if (await combobox.count()) return 'dropdown'
    const textbox = page.getByRole('textbox', { name: /state|province|regi[oã]o/i })
    if (await textbox.count()) return 'text'
    return 'none'
  }

  await setClinic({ country: 'IN' })
  await bodyText('/patients/new')
  const inControl = await stateControl()
  await setClinic({ country: 'BR' })
  await bodyText('/patients/new')
  const brControl = await stateControl()
  record(
    'country drives the region field',
    inControl === 'dropdown' && brControl === 'text',
    `IN -> ${inControl}, BR -> ${brControl} (BR has no region list, so a free-text field)`
  )
  await setClinic({ country: original.country })

  // =========================================================================
  // 4. Time zone — timestamps follow the clinic's zone
  // =========================================================================
  await setClinic({ timezone: 'Asia/Kolkata' })
  const kolkataText = await bodyText('/reports/audit-log')
  await setClinic({ timezone: 'America/Sao_Paulo' })
  const saoPauloText = await bodyText('/reports/audit-log')
  const stamp = (text) => text.match(/\d{2} [A-Za-z]{3} \d{4}, \d{2}:\d{2}:\d{2}/)?.[0] ?? null
  record(
    'timezone drives the timestamps',
    stamp(kolkataText) !== null && stamp(kolkataText) !== stamp(saoPauloText),
    `Kolkata ${stamp(kolkataText)} vs São Paulo ${stamp(saoPauloText)}`
  )
  await setClinic({ timezone: original.timezone })

  // =========================================================================
  // 5. Working hours — the slots offered follow the clinic's schedule
  // =========================================================================
  const hours = {
    sunday: { open: null, close: null },
    monday: { open: '10:00', close: '12:00' },
    tuesday: { open: '10:00', close: '12:00' },
    wednesday: { open: '10:00', close: '12:00' },
    thursday: { open: '10:00', close: '12:00' },
    friday: { open: '10:00', close: '12:00' },
    saturday: { open: null, close: null },
  }
  await setClinic({ workingHours: JSON.stringify(hours) })

  const staffRes = await page.request.get(`${BASE}/api/staff`)
  const staffList = (await staffRes.json()).staff ?? (await staffRes.json())
  const doctor = (Array.isArray(staffList) ? staffList : []).find(
    (s) => s.role === 'DOCTOR' || s.user?.role === 'DOCTOR'
  )

  // A Monday inside the new window, and a Sunday the clinic is now closed on.
  const nextMonday = (() => {
    const date = new Date()
    date.setUTCDate(date.getUTCDate() + ((8 - date.getUTCDay()) % 7 || 7))
    return date.toISOString().slice(0, 10)
  })()
  const nextSunday = (() => {
    const date = new Date()
    date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7 || 7))
    return date.toISOString().slice(0, 10)
  })()

  const slotFor = async (date) => {
    const res = await page.request.get(
      `${BASE}/api/appointments/slots?date=${date}&doctorId=${doctor.id}`
    )
    return res.json()
  }
  const openDay = await slotFor(nextMonday)
  const closedDay = await slotFor(nextSunday)
  const times = (openDay.slots ?? []).map((s) => s.time ?? s.startTime ?? '')
  const withinWindow = times.length > 0 && times.every((t) => t >= '10:00' && t <= '12:00')
  record(
    'working hours drive the slots',
    withinWindow && closedDay.available === false,
    `Monday ${nextMonday} -> ${times.length} slots (${times[0]}–${times[times.length - 1]}); Sunday ${nextSunday} -> available=${closedDay.available} (${closedDay.reason ?? ''})`
  )
  await setClinic({ workingHours: original.workingHours })

  // =========================================================================
  // 6. Holidays — listed in Settings → Appointments and block the slots
  // =========================================================================
  const holidayDate = nextMonday
  const holidayName = 'Sweep Holiday'
  const createHoliday = await page.request.post(`${BASE}/api/settings/holidays`, {
    data: { name: holidayName, date: new Date(`${holidayDate}T00:00:00Z`).toISOString() },
  })
  const holidayOk = createHoliday.ok()
  const appointmentsText = await bodyText('/settings/appointments')
  const listed = appointmentsText.includes(holidayName)
  const holidaySlots = await slotFor(holidayDate)
  record(
    'holidays are listed and close the day',
    holidayOk && listed && holidaySlots.available === false,
    `created=${holidayOk} listed=${listed} slots available=${holidaySlots.available} (${holidaySlots.reason ?? ''})`
  )
  if (holidayOk) {
    const created = (await createHoliday.json()).data
    await page.request.delete(`${BASE}/api/settings/holidays?id=${created.id}`)
  }

  // =========================================================================
  // 7. Procedures — the catalogue reaches the procedures page and the forms
  // =========================================================================
  const procedureCode = `SWP${Date.now().toString().slice(-6)}`
  const createProcedure = await page.request.post(`${BASE}/api/settings/procedures`, {
    data: {
      code: procedureCode,
      name: 'Sweep Procedure',
      category: 'RESTORATIVE',
      basePrice: 1234,
      defaultDuration: 45,
    },
  })
  const proceduresText = await bodyText('/settings/procedures')
  const procedureListed = proceduresText.includes('Sweep Procedure')
  const treatmentsText = await bodyText('/treatments/new')
  const procedureInForm = treatmentsText.includes('Sweep Procedure')
  record(
    'procedure catalogue reaches the pages',
    createProcedure.ok() && procedureListed && procedureInForm,
    `created=${createProcedure.ok()} listed=${procedureListed} in new-treatment form=${procedureInForm}`
  )
  if (createProcedure.ok()) {
    const created = (await createProcedure.json()).data
    await page.request.delete(`${BASE}/api/settings/procedures/${created.id}`)
  }

  // =========================================================================
  // 8. Patient portal — the switch decides whether the portal answers
  // =========================================================================
  const portalCall = async () => {
    const res = await page.request.post(`${BASE}/api/patient-portal/auth/send-otp`, {
      data: { phone: '0000000000', hospitalSlug: 'demo-dental-clinic' },
    })
    return { status: res.status(), body: await res.json().catch(() => ({})) }
  }
  await setClinic({ patientPortalEnabled: false })
  const portalOff = await portalCall()
  await setClinic({ patientPortalEnabled: true })
  const portalOn = await portalCall()
  record(
    'patient portal switch is honoured',
    portalOff.status === 403 && portalOn.status !== 403,
    `disabled -> ${portalOff.status} (${portalOff.body.error ?? ''}); enabled -> ${portalOn.status} (${portalOn.body.error ?? 'sent'})`
  )
  await setClinic({ patientPortalEnabled: original.patientPortalEnabled })

  // =========================================================================
  // 9. Theme — the dark mode choice is applied and kept
  // =========================================================================
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
  const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
  const toggle = page.getByRole('button', { name: /theme|tema/i }).first()
  if ((await toggle.count()) === 0) {
    record('theme switch', false, 'the theme button was not found')
  } else {
    await toggle.click()
    await page.getByRole('menuitem', { name: /^dark$/i }).click()
    await sleep(300)
    const darkAfterClick = await isDark()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await sleep(500)
    const darkAfterReload = await isDark()
    record(
      'theme switch is applied and kept',
      darkAfterClick && darkAfterReload,
      `dark after click=${darkAfterClick}, after reload=${darkAfterReload}`
    )
  }

  // --- restore --------------------------------------------------------------
  await setClinic({
    locale: original.locale,
    currency: original.currency,
    country: original.country,
    timezone: original.timezone,
    workingHours: original.workingHours,
    patientPortalEnabled: original.patientPortalEnabled,
  })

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
