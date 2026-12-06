// @ts-nocheck
// Billing for staff who can't see the clinic's finances: the sidebar offers
// them the billing pages their role can open, and nothing else.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'

const session = vi.hoisted(() => ({ role: 'RECEPTIONIST' }))
vi.mock('@/lib/auth-client', () => ({
  useSession: () => ({ data: { user: { id: 'u1', role: session.role } } }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
}))
vi.mock('@/components/ui/export-menu', () => ({ ExportMenu: () => <button>Export</button> }))
vi.mock('recharts', () => {
  const Noop = ({ children }) => <div>{children}</div>
  const names =
    'ResponsiveContainer BarChart Bar LineChart Line PieChart Pie Cell XAxis YAxis CartesianGrid Tooltip Legend AreaChart Area'
  return Object.fromEntries(names.split(' ').map((n) => [n, Noop]))
})

import BillingPage from '@/app/(dashboard)/billing/page'

const links = () => screen.getAllByRole('link').map((a) => a.getAttribute('href'))

describe('billing overview', () => {
  beforeEach(() => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  })

  it('shows a receptionist only the billing pages they can open, and no finances', async () => {
    session.role = 'RECEPTIONIST'
    await act(async () => {
      render(<BillingPage />)
    })
    const called = global.fetch.mock.calls.map(([url]) => String(url))
    expect(called.some((url) => url.startsWith('/api/billing/reports'))).toBe(false)
    expect(screen.queryByText('Error')).not.toBeInTheDocument()
    expect(links()).toEqual(
      expect.arrayContaining(['/billing/invoices', '/billing/payments', '/billing/payment-plans'])
    )
    for (const hidden of [
      '/billing/insurance',
      '/billing/insurance/providers',
      '/billing/reports',
    ]) {
      expect(links()).not.toContain(hidden)
    }
  })

  it('shows an admin the financial summary and every billing page', async () => {
    session.role = 'ADMIN'
    const zero = { amount: 0, count: 0 }
    global.fetch = vi.fn(async (url) => ({
      ok: true,
      json: async () =>
        String(url).includes('type=summary')
          ? {
              summary: {
                totalBilled: 1180,
                totalDiscounts: 0,
                invoiceCount: 1,
                totalCollected: 1180,
                paymentCount: 1,
                totalOutstanding: 0,
                outstandingInvoices: 0,
                insuranceClaimed: 0,
                insuranceSettled: 0,
                insuranceClaimCount: 0,
              },
              breakdowns: { byPaymentMethod: [], byInvoiceStatus: [] },
            }
          : String(url).includes('type=outstanding')
            ? {
                aging: {
                  current: zero,
                  days1_30: zero,
                  days31_60: zero,
                  days61_90: zero,
                  over90: zero,
                },
                totals: { totalOutstanding: 0, invoiceCount: 0 },
                invoices: [],
              }
            : {},
    }))
    await act(async () => {
      render(<BillingPage />)
    })
    const called = global.fetch.mock.calls.map(([url]) => String(url))
    expect(called.some((url) => url.startsWith('/api/billing/reports?type=summary'))).toBe(true)
    expect(links()).toEqual(
      expect.arrayContaining([
        '/billing/insurance',
        '/billing/insurance/pre-auth',
        '/billing/reports',
      ])
    )
  })
})
