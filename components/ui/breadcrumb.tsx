'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ChevronRight, Home } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Route segments are labelled from the catalogue, not from a table in this
 * file: the breadcrumb is the one place that names every module in the app,
 * and a hardcoded English map left the whole trail in English on a clinic
 * running in Brazilian Portuguese.
 *
 * The labels live under `breadcrumb.labels.<segment>`; a segment with no
 * entry (a slug nobody thought of) falls back to its own text.
 */

function isUUID(segment: string): boolean {
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment) ||
    /^c[a-z0-9]{24,}$/i.test(segment)
  )
}

export function Breadcrumb({ className }: { className?: string }) {
  const pathname = usePathname()
  const t = useTranslations('breadcrumb')

  const segments = pathname.split('/').filter(Boolean)

  if (segments.length <= 1) return null

  const crumbs = segments.map((segment, index) => {
    const href = '/' + segments.slice(0, index + 1).join('/')
    const isLast = index === segments.length - 1
    const label = isUUID(segment)
      ? t('details')
      : t.has(`labels.${segment}`)
        ? t(`labels.${segment}`)
        : segment.charAt(0).toUpperCase() + segment.slice(1).replace(/-/g, ' ')

    return { label, href, isLast }
  })

  return (
    <nav
      aria-label={t('ariaLabel')}
      className={cn('flex items-center gap-1.5 text-sm text-muted-foreground', className)}
    >
      <Link href="/dashboard" className="hover:text-foreground transition-colors">
        <Home className="h-3.5 w-3.5" />
      </Link>
      {crumbs.map((crumb) => (
        <div key={crumb.href} className="flex items-center gap-1.5">
          <ChevronRight className="h-3.5 w-3.5" />
          {crumb.isLast ? (
            <span className="font-medium text-foreground truncate max-w-[200px]">
              {crumb.label}
            </span>
          ) : (
            <Link
              href={crumb.href}
              className="hover:text-foreground transition-colors truncate max-w-[150px]"
            >
              {crumb.label}
            </Link>
          )}
        </div>
      ))}
    </nav>
  )
}
