'use client'

import { createContext, useContext, useMemo } from 'react'
import { useLocale } from 'next-intl'

import { createFormatters } from '@/lib/i18n/format'
import { defaultLocale, getLocaleDefaults } from '@/lib/i18n/config'

interface ClinicLocaleValue {
  /** The clinic's billing currency (ISO 4217, from Hospital.currency). */
  currency: string
  /** The clinic's IANA time zone (from Hospital.timezone). */
  timezone: string
  /** The clinic's country (ISO 3166-1 alpha-2, from Hospital.country). */
  country: string
}

// Default to the global default currency so a component rendered outside the
// provider — in a test, or a surface not yet wired — formats sensibly instead
// of throwing.
const ClinicLocaleContext = createContext<ClinicLocaleValue>({
  currency: getLocaleDefaults(defaultLocale).currency,
  timezone: getLocaleDefaults(defaultLocale).timezone,
  country: getLocaleDefaults(defaultLocale).country,
})

export function ClinicLocaleProvider({
  currency,
  timezone,
  country,
  children,
}: {
  currency: string
  timezone: string
  country: string
  children: React.ReactNode
}) {
  const value = useMemo(() => ({ currency, timezone, country }), [currency, timezone, country])
  return <ClinicLocaleContext.Provider value={value}>{children}</ClinicLocaleContext.Provider>
}

export function useClinicLocale(): ClinicLocaleValue {
  return useContext(ClinicLocaleContext)
}

/**
 * Formatters bound to the viewer's resolved locale (from next-intl), the
 * clinic's billing currency and the clinic's time zone. Use these in client
 * components in place of the fixed en-IN/INR helpers: the locale follows the
 * person's preference while the currency and the time zone stay the clinic's.
 */
export function useClinicFormatters() {
  const locale = useLocale()
  const { currency, timezone } = useClinicLocale()
  return useMemo(() => createFormatters(locale, currency, timezone), [locale, currency, timezone])
}
