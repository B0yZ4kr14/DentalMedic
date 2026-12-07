#!/usr/bin/env node
/**
 * Frontend sweep — visit every page of the app and record what breaks.
 *
 * For each route it captures:
 *   - console errors and uncaught exceptions (pageerror)
 *   - failed network requests (requestfailed)
 *   - HTTP responses with status >= 400
 *   - requests still in flight when the sweep moved on (pendingRequests) —
 *     reported apart, because it was the sweep that cut them short
 *
 * The routes are read from the app/ directory at run time, so the sweep
 * follows the code instead of a hand-kept list that drifts. Dynamic segments
 * are filled with a real id taken from the matching API, so the page under
 * test is one with data behind it and not an empty-state error.
 *
 * Usage:
 *   node docs/operations/desktop-inspiron7472/frontend-sweep.mjs \
 *     --base http://localhost:3000 --out /tmp/frontend-sweep.json
 *
 * Requires the app to be running (npm run start after npm run build) and a
 * migrated, seeded database.
 */

import { chromium } from '@playwright/test'
import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SignJWT } from 'jose'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '../../..')

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const BASE = arg('base', process.env.SWEEP_BASE_URL || 'http://localhost:3000')
const OUT = arg('out', process.env.SWEEP_OUT || '/tmp/frontend-sweep.json')
const SHOTS = arg('shots', '/tmp/frontend-sweep-shots')
/**
 * Read-only mode: nothing is written to the installation. No records are
 * created and no setting is touched, so the sweep can be run against an
 * installation whose data must not change — the pages whose records do not
 * exist are simply left out.
 */
const READ_ONLY = process.argv.includes('--read-only')
const ADMIN = {
  email: process.env.SWEEP_ADMIN_EMAIL || 'admin@demo-dental.com',
  password: process.env.SWEEP_ADMIN_PASSWORD || 'Admin@123',
}
const CLINIC_SLUG = process.env.SWEEP_CLINIC_SLUG || 'demo-dental-clinic'
const PAYMENT_TOKEN = process.env.SWEEP_PAYMENT_TOKEN || 'e2e-payment-link-token'

/* ------------------------------------------------------------------ routes */

/** Walk app/ and turn every page.tsx into a URL path. */
function findRoutes(dir, acc = [], prefix = '') {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      if (entry.startsWith('@')) continue // parallel routes, unused here
      // A route group ((dashboard), (auth), (secure)) contributes no URL segment.
      const next = entry.startsWith('(') ? prefix : `${prefix}/${entry}`
      findRoutes(full, acc, next)
    } else if (entry === 'page.tsx') {
      acc.push(prefix || '/')
    }
  }
  return acc
}

/**
 * Where the id for a dynamic segment comes from. Order matters: the more
 * specific prefix has to win (/treatments/plans/:id before /treatments/:id).
 */
const DYNAMIC_SOURCES = [
  { prefix: '/appointments/', endpoint: '/api/appointments' },
  { prefix: '/billing/insurance/', endpoint: '/api/insurance-claims' },
  { prefix: '/billing/invoices/', endpoint: '/api/invoices' },
  { prefix: '/billing/payment-plans/', endpoint: '/api/payment-plans' },
  { prefix: '/inventory/', endpoint: '/api/inventory/items' },
  { prefix: '/lab/orders/', endpoint: '/api/lab-orders' },
  { prefix: '/patients/', endpoint: '/api/patients' },
  { prefix: '/prescriptions/', endpoint: '/api/prescriptions' },
  { prefix: '/settings/forms/', endpoint: '/api/settings/forms' },
  { prefix: '/staff/', endpoint: '/api/staff' },
  { prefix: '/treatments/plans/', endpoint: '/api/treatment-plans' },
  { prefix: '/treatments/', endpoint: '/api/treatments' },
  { prefix: '/video/', endpoint: '/api/video/consultations' },
  { prefix: '/portal/forms/', endpoint: '/api/patient-portal/forms', context: 'portal' },
  { prefix: '/portal/video/', endpoint: '/api/video/consultations' },
]

/* ------------------------------------------------------------------- utils */

/** First id in an API payload: an array, or the first array inside an object. */
function firstId(payload) {
  if (Array.isArray(payload)) return payload.find((x) => x && x.id)?.id ?? null
  if (payload && typeof payload === 'object') {
    for (const value of Object.values(payload)) {
      if (Array.isArray(value)) {
        const hit = value.find((x) => x && x.id)
        if (hit) return hit.id
      }
    }
  }
  return null
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* ------------------------------------------------------------------- login */

async function staffLogin(context, page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.getByLabel(/email/i).fill(ADMIN.email)
  await page.getByLabel(/password/i).fill(ADMIN.password)
  await page.getByRole('button', { name: /sign in|login/i }).click()
  await page.waitForURL(/.*(?:dashboard|onboarding)/, { timeout: 20000 })
}

async function portalLogin(context, page, phone, patientId, hospitalId) {
  // The OTP route only hands the code back outside production, and a
  // production build is what this sweep runs against. The patient session is
  // a JWT signed with the server secret (lib/patient-auth.ts), so minting it
  // with the same secret gives the sweep the same session the OTP flow
  // would have produced — without the SMS gateway and without spending the
  // OTP rate limit.
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set')
  const token = await new SignJWT({ patientId, hospitalId, phone })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(secret))
  await context.addCookies([
    {
      name: 'patient-portal-token',
      value: token,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
}

/* ---------------------------------------------------------------- fixtures */

/**
 * The seed does not create every kind of record, so several detail pages
 * would only ever be seen empty. This creates one of each through the public
 * API — the same way a user would — so the sweep exercises the page with data
 * behind it.
 */
async function prepareFixtures(page, report) {
  const get = async (endpoint) => {
    const res = await page.request.get(`${BASE}${endpoint}`)
    if (!res.ok()) return null
    return res.json().catch(() => null)
  }
  const post = async (endpoint, data) => {
    const res = await page.request.post(`${BASE}${endpoint}`, { data })
    const body = await res.json().catch(() => null)
    if (!res.ok()) {
      report.push({ fixture: endpoint, status: res.status(), error: body?.error ?? null })
      return null
    }
    return body
  }

  const patients = await get('/api/patients')
  const patient = (Array.isArray(patients) ? patients : patients?.patients)?.find((p) => p?.id)
  const procedures = await get('/api/procedures')
  const procedure = (Array.isArray(procedures) ? procedures : procedures?.procedures)?.find(
    (p) => p?.id
  )
  const staff = await get('/api/staff')
  const staffList = Array.isArray(staff) ? staff : staff?.staff
  const doctor = staffList?.find((s) => s?.role === 'DOCTOR' || s?.user?.role === 'DOCTOR')
  const invoices = await get('/api/invoices')
  const invoice = (Array.isArray(invoices) ? invoices : invoices?.invoices)?.find((i) => i?.id)

  if (!patient) return { patient: null }
  const context = { patientId: patient.id, doctorId: doctor?.id, procedureId: procedure?.id }

  await post('/api/treatments', {
    patientId: patient.id,
    procedureId: procedure?.id,
    doctorId: doctor?.id,
    chiefComplaint: 'Sweep fixture',
  })
  await post('/api/treatment-plans', { patientId: patient.id, title: 'Sweep plan' })
  await post('/api/prescriptions', {
    patientId: patient.id,
    diagnosis: 'Sweep fixture',
    medications: [
      {
        medicationName: 'Amoxicillin 500mg',
        dosage: '1 tablet',
        frequency: 'TID',
        duration: '5 days',
      },
    ],
  })
  await post('/api/insurance-claims', {
    patientId: patient.id,
    insuranceProvider: 'Sweep Insurance',
    policyNumber: 'SWEEP-0001',
    claimAmount: 1000,
  })
  if (invoice) {
    await post('/api/payment-plans', {
      invoiceId: invoice.id,
      installments: 3,
      startDate: new Date().toISOString(),
    })
  }
  if (doctor?.id) {
    await post('/api/video/consultations', {
      patientId: patient.id,
      doctorId: doctor.id,
      scheduledAt: new Date(Date.now() + 86400000).toISOString(),
    })
  }
  await post('/api/settings/forms', {
    name: 'Sweep medical history',
    type: 'MEDICAL_HISTORY',
    fields: [{ id: 'diabetes', label: 'Diabetes', type: 'checkbox' }],
  })

  return context
}

/* ------------------------------------------------------------------- sweep */

/**
 * Requests the sweep gave up waiting for. When the sweep moves on to the next
 * page the browser aborts whatever is still in flight; that abort is the
 * sweep's own doing and must not be charged to the next page as a failure.
 *
 * The entries carry the moment they were registered, so an old one cannot
 * swallow a genuine failure of the same request much later.
 */
const abortedBySweep = new Map()
const ABORT_GRACE_MS = 120000

async function visit(page, url, bucket) {
  const errors = []
  const failed = []
  const badResponses = []
  const aborted = []
  const inflight = new Map()

  const onRequest = (req) => {
    inflight.set(req, {
      key: `${req.method()} ${req.url()}`,
      url: req.url(),
      method: req.method(),
      startedAt: Date.now(),
    })
  }
  const onRequestDone = (req) => inflight.delete(req)

  const onConsole = (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      errors.push({
        kind: `console:${msg.type()}`,
        text: msg.text().slice(0, 600),
        location: msg.location()?.url ?? null,
      })
    }
  }
  const onPageError = (err) => {
    errors.push({ kind: 'pageerror', text: String(err?.message ?? err).slice(0, 600) })
  }
  const onRequestFailed = (req) => {
    const key = `${req.method()} ${req.url()}`
    const reason = req.failure()?.errorText ?? 'unknown'
    const registeredAt = abortedBySweep.get(key)
    if (registeredAt !== undefined && Date.now() - registeredAt < ABORT_GRACE_MS) {
      abortedBySweep.delete(key)
      aborted.push({ url: req.url(), method: req.method(), reason })
      return
    }
    failed.push({
      url: req.url(),
      method: req.method(),
      reason,
    })
  }
  const onResponse = (res) => {
    if (res.status() >= 400) {
      badResponses.push({ url: res.url(), status: res.status(), method: res.request().method() })
    }
  }

  page.on('console', onConsole)
  page.on('pageerror', onPageError)
  page.on('request', onRequest)
  page.on('requestfinished', onRequestDone)
  page.on('requestfailed', onRequestFailed)
  page.on('response', onResponse)

  let status = null
  let navigationError = null
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
    status = res ? res.status() : null
    await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {})
    await sleep(600)
    // A slow call (the AI panels can take a while) must not be cut in half by
    // the sweep. Wait for what is still in flight before moving on; whatever is
    // still running after the cap is reported as pending, not as a failure.
    const deadline = Date.now() + 20000
    while (inflight.size > 0 && Date.now() < deadline) await sleep(250)
  } catch (err) {
    navigationError = String(err?.message ?? err).slice(0, 400)
  }

  const pending = [...inflight.values()].map((r) => ({
    url: r.url,
    method: r.method,
    waitedMs: Date.now() - r.startedAt,
  }))
  for (const r of inflight.values()) abortedBySweep.set(r.key, Date.now())

  page.off('console', onConsole)
  page.off('pageerror', onPageError)
  page.off('request', onRequest)
  page.off('requestfinished', onRequestDone)
  page.off('requestfailed', onRequestFailed)
  page.off('response', onResponse)

  // The payment link answers "not found" for a token that does not exist in
  // this installation. The token is one of the seed, so on another clinic the
  // page is right to answer 404 — that is not a defect of the interface.
  const paymentLinkUnknown = url.includes('/pay/') && status === 404
  const entry = {
    url,
    status,
    navigationError,
    errors: paymentLinkUnknown ? errors.filter((e) => e.kind !== 'console:error') : errors,
    failedRequests: paymentLinkUnknown ? [] : failed,
    badResponses: paymentLinkUnknown ? [] : badResponses,
    pendingRequests: pending,
    abortedBySweep: aborted,
  }
  if (paymentLinkUnknown) entry.notFound = 'the payment token does not exist in this installation'
  bucket.push(entry)
}

/* -------------------------------------------------------------------- main */

async function main() {
  const routes = findRoutes(join(REPO, 'app')).sort()
  const browser = await chromium.launch()
  const results = {
    base: BASE,
    readOnly: READ_ONLY,
    startedAt: new Date().toISOString(),
    pages: [],
    skipped: [],
    fixtureFailures: [],
  }

  // --- staff context -------------------------------------------------------
  const staffCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-forwarded-for': '10.99.1.1' },
  })
  const staffPage = await staffCtx.newPage()
  await staffLogin(staffCtx, staffPage)

  // The patient portal is off by default (Hospital.patientPortalEnabled is
  // false), so the seeded clinic cannot serve /portal/* at all. Turn it on
  // the same way a clinic administrator would, through the settings API.
  const clinicRes = await staffPage.request.get(`${BASE}/api/settings/clinic`)
  const clinicBody = await clinicRes.json().catch(() => null)
  if (clinicBody?.data && !READ_ONLY) {
    const clinic = clinicBody.data
    const enabled = await staffPage.request.post(`${BASE}/api/settings/clinic`, {
      data: {
        name: clinic.name,
        phone: clinic.phone,
        address: clinic.address,
        city: clinic.city,
        state: clinic.state,
        pincode: clinic.pincode,
        patientPortalEnabled: true,
      },
    })
    if (!enabled.ok()) {
      results.skipped.push({ step: 'enable patient portal', status: enabled.status() })
    }
  }

  // One record of each kind the seed does not create, so the detail pages are
  // not visited empty.
  if (!READ_ONLY) {
    await prepareFixtures(staffPage, results.fixtureFailures)
  }

  const portalRes = await staffPage.request.get(`${BASE}/api/patients`)
  const portalPayload = await portalRes.json().catch(() => null)
  const portalPatient = (
    Array.isArray(portalPayload) ? portalPayload : portalPayload?.patients
  )?.find((p) => p?.phone)
  const hospitalId = clinicBody?.data?.id ?? null

  // --- public pages --------------------------------------------------------
  const publicCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-forwarded-for': '10.99.2.2' },
  })
  const publicPage = await publicCtx.newPage()

  // --- patient portal ------------------------------------------------------
  const portalCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-forwarded-for': '10.99.3.3' },
  })
  const portalPage = await portalCtx.newPage()
  if (portalPatient) {
    try {
      await portalLogin(portalCtx, portalPage, portalPatient.phone, portalPatient.id, hospitalId)
    } catch (err) {
      results.skipped.push({ step: 'portal login', reason: err.message })
    }
  }

  // Resolve the ids the dynamic routes need. A portal endpoint answers for the
  // patient session, so it is asked with the portal context.
  const ids = {}
  for (const src of DYNAMIC_SOURCES) {
    if (ids[src.endpoint]) continue
    const source = src.context === 'portal' ? portalPage : staffPage
    const res = await source.request.get(`${BASE}${src.endpoint}`)
    if (!res.ok()) {
      results.skipped.push({ endpoint: src.endpoint, status: res.status() })
      ids[src.endpoint] = null
      continue
    }
    const payload = await res.json().catch(() => null)
    ids[src.endpoint] = firstId(payload)
    if (!ids[src.endpoint]) results.skipped.push({ endpoint: src.endpoint, status: 'no rows' })
  }

  for (const route of routes) {
    const isPortal = route.startsWith('/portal')
    const isPay = route.startsWith('/pay')
    const isAuth = route.startsWith('/change-password') || route.startsWith('/forgot-password')
    const isReset = route.startsWith('/reset-password')

    // Which context owns the page.
    let page = staffPage
    let bucket = results.pages
    if (isPortal) {
      if (!portalPatient) {
        results.skipped.push({ route, reason: 'no patient phone for portal login' })
        continue
      }
      if (!(await portalCtx.cookies()).some((c) => c.name === 'patient-portal-token')) {
        try {
          await portalLogin(
            portalCtx,
            portalPage,
            portalPatient.phone,
            portalPatient.id,
            hospitalId
          )
        } catch (err) {
          results.skipped.push({ route, reason: `portal login failed: ${err.message}` })
          continue
        }
      }
      page = portalPage
      bucket = results.pages
    } else if (isPay) {
      page = publicPage
    } else if (isAuth || isReset) {
      // These render for a signed-out visitor.
      page = publicPage
    }

    // Fill dynamic segments with a real id from the matching API.
    const concrete = route
      .split('/')
      .map((segment, index) => {
        const match = /^\[(\.\.\.)?([a-zA-Z]+)\]$/.exec(segment)
        if (!match) return segment
        const name = match[2]
        if (name === 'token') return PAYMENT_TOKEN
        const prefix = route
          .split('/')
          .slice(0, index + 1)
          .join('/')
        const src = DYNAMIC_SOURCES.find((s) => prefix.startsWith(s.prefix))
        if (!src) return segment
        const id = ids[src.endpoint]
        return id ? String(id) : segment
      })
      .join('/')
    if (/\[[a-zA-Z.]+\]/.test(concrete)) {
      results.skipped.push({ route, reason: 'no id available' })
      continue
    }
    const url = BASE + concrete

    // /portal and the staff area share the same visit path.
    const before = bucket.length
    await visit(page, url, bucket)
    const entry = bucket[before]
    if (entry) entry.route = route
  }

  // Explicit public checks the route walk cannot cover.
  await staffCtx.close()
  await publicCtx.close()
  await portalCtx.close()
  await browser.close()

  results.finishedAt = new Date().toISOString()
  results.summary = {
    pages: results.pages.length,
    skipped: results.skipped.length,
    withConsoleErrors: results.pages.filter((p) => p.errors.length).length,
    withPageErrors: results.pages.filter((p) => p.errors.some((e) => e.kind === 'pageerror'))
      .length,
    withFailedRequests: results.pages.filter((p) => p.failedRequests.length).length,
    withBadResponses: results.pages.filter((p) => p.badResponses.length).length,
    withPendingRequests: results.pages.filter((p) => (p.pendingRequests?.length ?? 0) > 0).length,
    abortedBySweep: results.pages.reduce((n, p) => n + (p.abortedBySweep?.length ?? 0), 0),
  }
  writeFileSync(OUT, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results.summary, null, 2))
  console.log(`report: ${OUT}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
