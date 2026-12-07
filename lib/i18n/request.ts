import { getRequestConfig } from 'next-intl/server'

import { getServerSession } from '@/lib/auth'
import { getAuthenticatedPatient } from '@/lib/patient-auth'
import { prisma } from '@/lib/prisma'
import { defaultLocale, getLocaleDefaults, resolveLocaleCascade, type Locale } from './config'

/**
 * Locale resolution, most specific first.
 *
 * There is deliberately no `/[locale]/` URL segment — see docs/LOCALIZATION.md.
 * Three surfaces resolve differently because they authenticate differently:
 *
 *   Staff UI      User.locale    ?? Hospital.locale ?? default
 *   Patient portal Patient.locale ?? Hospital.locale ?? default
 *   Public pages  ?lang=         ?? Hospital.locale ?? default
 *
 * `null` on the person means "inherit from the clinic" — it is not a stored
 * preference. That is why these go through `resolveLocaleCascade` rather than
 * `resolveLocale(a ?? b)`: the latter would treat an unsupported stored value
 * as a decision and skip the clinic entirely.
 *
 * Anything that goes wrong here (no session, unreachable database, a locale
 * string that is no longer supported) falls back to the default rather than
 * throwing: a formatting concern must never be able to take a page down.
 */

/**
 * The clinic's own context for a request: the locale to render in and the
 * time zone to render times in.
 *
 * The time zone comes from `Hospital.timezone`, not from the locale's regional
 * default: a clinic that sets America/Sao_Paulo shows its appointments in São
 * Paulo time even while the interface is in English.
 */
interface RequestContext {
  locale: Locale
  /** The clinic's IANA time zone, or null when the request has no clinic. */
  timezone: string | null
}

/** A stored time zone that Intl cannot use must never reach a formatter. */
function usableTimeZone(timezone: string | null | undefined): string | null {
  if (!timezone) return null
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return timezone
  } catch {
    return null
  }
}

/**
 * Staff locale and clinic time zone, or `null` when there is no staff session.
 *
 * One query, not two. This runs on every server-rendered request, so the
 * clinic's locale and time zone are joined rather than fetched separately.
 */
async function resolveStaffContext(): Promise<RequestContext | null> {
  const session = await getServerSession()
  const userId = session?.user?.id
  if (!userId) return null

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { locale: true, hospital: { select: { locale: true, timezone: true } } },
  })
  if (!user) return null

  return {
    locale: resolveLocaleCascade(user.locale, user.hospital?.locale),
    timezone: usableTimeZone(user.hospital?.timezone),
  }
}

/**
 * Patient locale and clinic time zone, or `null` when there is no patient
 * session.
 *
 * The portal needs its own path: `auth()` is staff-only, and patients
 * authenticate through the OTP cookie in `lib/patient-auth.ts`. The extra
 * lookup is a primary-key read on a page render, which is worth paying to
 * reuse the token verification and the is-still-active check rather than
 * duplicating them here.
 */
async function resolvePatientContext(): Promise<RequestContext | null> {
  const authenticated = await getAuthenticatedPatient()
  if (!authenticated) return null

  const patient = await prisma.patient.findUnique({
    where: { id: authenticated.id },
    select: { locale: true, hospital: { select: { locale: true, timezone: true } } },
  })
  if (!patient) return null

  return {
    locale: resolveLocaleCascade(patient.locale, patient.hospital?.locale),
    timezone: usableTimeZone(patient.hospital?.timezone),
  }
}

/**
 * The clinic's context for the current request, whoever is making it.
 *
 * Staff first, then patient — a browser can hold both cookies at once (a
 * receptionist checking the portal), and the staff session is the more
 * specific context in that case. Anonymous requests get no clinic, and so no
 * time zone: the caller falls back to the locale's regional default.
 */
async function getRequestContext(): Promise<RequestContext | null> {
  try {
    const staff = await resolveStaffContext()
    if (staff) return staff

    return await resolvePatientContext()
  } catch {
    return null
  }
}

/**
 * The locale for the current request, whoever is making it.
 *
 * Staff first, then patient — a browser can hold both cookies at once (a
 * receptionist checking the portal), and the staff session is the more
 * specific context in that case. Anonymous requests get the default; public
 * pages that know which clinic they belong to should call
 * `resolvePublicLocale` from ./config instead — it is pure, so importing it
 * does not drag next-auth into a page that has no session to read.
 */
export async function getLocaleForRequest(): Promise<Locale> {
  const context = await getRequestContext()
  return context?.locale ?? defaultLocale
}

/**
 * The clinic's time zone for the current request, or `null` when the request
 * has no clinic (an anonymous visitor). The interface falls back to the
 * locale's regional zone in that case.
 */
export async function getTimezoneForRequest(): Promise<string | null> {
  const context = await getRequestContext()
  return context?.timezone ?? null
}

/**
 * Locale for an API response, e.g. its error messages. The same as a page
 * render (staff, then patient, then the default), plus the mobile app's
 * Bearer token, which carries the staff user's id. Anonymous requests get
 * the default, as public pages do, so an error matches the page showing it.
 */
export async function getLocaleForApiRequest(): Promise<Locale> {
  try {
    const { headers } = await import('next/headers')
    const authorization = (await headers()).get('authorization')
    if (authorization?.startsWith('Bearer ')) {
      const { jwtVerify } = await import('jose')
      const secret = new TextEncoder().encode(process.env.NEXTAUTH_SECRET!)
      const { payload } = await jwtVerify(authorization.slice(7), secret, {
        algorithms: ['HS256'],
      })
      if (typeof payload.sub === 'string') {
        const user = await prisma.user.findUnique({
          where: { id: payload.sub },
          select: { locale: true, hospital: { select: { locale: true } } },
        })
        if (user) return resolveLocaleCascade(user.locale, user.hospital?.locale)
      }
    }
  } catch {
    // Not a valid mobile token: fall through to the cookie sessions.
  }
  return getLocaleForRequest()
}

/**
 * Portal-only resolver, for code that already knows it is on a patient
 * surface and should not pay for an `auth()` call that cannot succeed.
 */
export async function getLocaleForPatientRequest(): Promise<Locale> {
  try {
    return (await resolvePatientContext())?.locale ?? defaultLocale
  } catch {
    return defaultLocale
  }
}

async function loadMessages(locale: Locale) {
  return (await import(`../../messages/${locale}.json`)).default
}

export default getRequestConfig(async () => {
  const context = await getRequestContext()
  const locale = context?.locale ?? defaultLocale
  // The clinic's time zone wins over the locale's regional default, so the
  // times the interface shows are the clinic's own wall-clock times.
  const timezone = context?.timezone ?? getLocaleDefaults(locale).timezone

  return {
    locale,
    timeZone: timezone,
    messages: await loadMessages(locale),
  }
})
