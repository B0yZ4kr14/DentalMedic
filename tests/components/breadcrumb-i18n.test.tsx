// @ts-nocheck
/**
 * The breadcrumb renders the catalogue, not a table baked into the component.
 *
 * These tests load the Brazilian Portuguese catalogue on purpose: the whole
 * point of the change is that a pt-BR clinic sees "Pacientes > Detalhes",
 * and a missing key would otherwise fall back to the English wording
 * without anybody noticing.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ path: '/patients/8d1f2e3a-4b5c-4d6e-8f90-1a2b3c4d5e6f' }))

vi.mock('next/navigation', () => ({
  usePathname: () => h.path,
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}))

vi.mock('next-intl', async () => {
  const messages = (await import('@/messages/pt-BR.json')).default as Record<string, unknown>
  const resolve = (namespace: string | undefined, key: string): unknown => {
    const path = namespace ? `${namespace}.${key}` : key
    return path
      .split('.')
      .reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as any)[k] : undefined), messages)
  }
  const makeT = (namespace?: string) => {
    const t = (key: string) => {
      const msg = resolve(namespace, key)
      return typeof msg === 'string' ? msg : namespace ? `${namespace}.${key}` : key
    }
    ;(t as any).has = (key: string) => resolve(namespace, key) !== undefined
    ;(t as any).raw = (key: string) => resolve(namespace, key)
    return t
  }
  const cache = new Map<string, ReturnType<typeof makeT>>()
  return {
    useTranslations: (namespace?: string) => {
      const key = namespace ?? ''
      if (!cache.has(key)) cache.set(key, makeT(namespace))
      return cache.get(key)!
    },
    useLocale: () => 'pt-BR',
    useMessages: () => messages,
  }
})

import { Breadcrumb } from '@/components/ui/breadcrumb'

describe('the breadcrumb follows the clinic locale', () => {
  it('names the module in Portuguese', () => {
    h.path = '/patients/8d1f2e3a-4b5c-4d6e-8f90-1a2b3c4d5e6f'
    render(<Breadcrumb />)
    expect(screen.getByText('Pacientes')).toBeInTheDocument()
  })

  it('names a record in Portuguese instead of "Details"', () => {
    h.path = '/patients/8d1f2e3a-4b5c-4d6e-8f90-1a2b3c4d5e6f'
    render(<Breadcrumb />)
    expect(screen.getByText('Pacientes')).toBeInTheDocument()
    expect(screen.getByText('Detalhes')).toBeInTheDocument()
    expect(screen.queryByText('Details')).not.toBeInTheDocument()
  })

  it('walks a nested route', () => {
    h.path = '/settings/billing/invoices'
    render(<Breadcrumb />)
    expect(screen.getByText('Configurações')).toBeInTheDocument()
    expect(screen.getByText('Faturamento')).toBeInTheDocument()
    expect(screen.getByText('Faturas')).toBeInTheDocument()
  })

  it('falls back to the route text for a segment nobody labelled', () => {
    h.path = '/patients/some-unknown-slug'
    render(<Breadcrumb />)
    expect(screen.getByText('Some unknown slug')).toBeInTheDocument()
  })

  it('labels the trail for screen readers in Portuguese', () => {
    h.path = '/patients/8d1f2e3a-4b5c-4d6e-8f90-1a2b3c4d5e6f'
    const { container } = render(<Breadcrumb />)
    expect(container.querySelector('nav')?.getAttribute('aria-label')).toBe('Trilha de navegação')
  })

  it('renders nothing on a top-level route', () => {
    h.path = '/patients'
    const { container } = render(<Breadcrumb />)
    expect(container.querySelector('nav')).toBeNull()
  })
})
