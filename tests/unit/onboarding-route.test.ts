// @ts-nocheck
/**
 * Regression guard for the onboarding route.
 *
 * The clinic created by the public signup has `onboardingCompleted = false`, so
 * the dashboard layout redirects every page to /onboarding. If the onboarding
 * wizard itself lived inside the (dashboard) group, that layout would wrap it
 * and redirect /onboarding to /onboarding: an infinite redirect loop that
 * leaves the user signed in but unable to open any page.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Next's redirect() throws; emulate that so the layout stops at the redirect.
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    const error = new Error(`NEXT_REDIRECT:${url}`)
    ;(error as any).digest = `NEXT_REDIRECT;${url}`
    throw error
  },
}))

const mockGetServerSession = vi.hoisted(() => vi.fn())
vi.mock('@/lib/auth', () => ({ getServerSession: mockGetServerSession }))

const mockUserFindUnique = vi.hoisted(() => vi.fn())
const mockHospitalFindUnique = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    hospital: { findUnique: mockHospitalFindUnique },
  },
}))

vi.mock('@/components/layout/dashboard-shell', () => ({
  DashboardShell: ({ children }: any) => children,
}))
vi.mock('@/components/i18n/clinic-locale-provider', () => ({
  ClinicLocaleProvider: ({ children }: any) => children,
}))

import DashboardLayout from '../../app/(dashboard)/layout'

const ROOT = join(__dirname, '..', '..')

async function renderLayout(hospital: { onboardingCompleted: boolean } | null) {
  mockGetServerSession.mockResolvedValue({
    user: { id: 'user-1', email: 'staff@clinic.test', role: 'ADMIN', hospitalId: 'hosp-1' },
  })
  mockUserFindUnique.mockResolvedValue({ mustChangePassword: false })
  mockHospitalFindUnique.mockResolvedValue(
    hospital === null
      ? null
      : {
          id: 'hosp-1',
          name: 'Clinic',
          plan: 'SELF_HOSTED',
          logo: null,
          currency: 'INR',
          ...hospital,
        }
  )
  return DashboardLayout({ children: 'content' } as any)
}

describe('onboarding route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('lives outside the (dashboard) group, so the layout cannot redirect it to itself', () => {
    expect(existsSync(join(ROOT, 'app', '(onboarding)', 'onboarding', 'page.tsx'))).toBe(true)
    expect(existsSync(join(ROOT, 'app', '(dashboard)', 'onboarding'))).toBe(false)
  })

  it('redirects the dashboard to /onboarding while the clinic has not completed it', async () => {
    await expect(renderLayout({ onboardingCompleted: false })).rejects.toThrow(
      'NEXT_REDIRECT:/onboarding'
    )
  })

  it('renders the dashboard once the clinic has completed the onboarding', async () => {
    const result = await renderLayout({ onboardingCompleted: true })
    expect(result).toBeTruthy()
  })

  it('does not redirect when the clinic cannot be read', async () => {
    const result = await renderLayout(null)
    expect(result).toBeTruthy()
  })
})
