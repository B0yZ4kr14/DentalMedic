'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { KeyRound, UserCog } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/**
 * This installation authenticates locally: the address is a login identifier
 * and nothing is ever sent to it. So there is no reset link to ask for — the
 * clinic administrator sets the password from Settings → Staff, and the person
 * chooses their own the first time they sign in.
 */
export default function ForgotPasswordPage() {
  const t = useTranslations('auth.forgot')

  return (
    <Card className="shadow-lg">
      <CardHeader className="space-y-1 text-center">
        <div className="mb-4 flex justify-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <KeyRound className="h-6 w-6" />
          </div>
        </div>
        <CardTitle className="text-2xl font-bold">{t('heading')}</CardTitle>
        <CardDescription>{t('subheading')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-3 rounded-lg border bg-muted/40 p-4">
          <UserCog className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-medium">{t('adminTitle')}</p>
            <p className="text-sm text-muted-foreground">{t('adminBody')}</p>
          </div>
        </div>
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">{t('backToLogin')}</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
