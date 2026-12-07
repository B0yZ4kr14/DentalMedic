'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { Loader2, Save } from 'lucide-react'

/**
 * What the patient agreed to receive.
 *
 * The messaging services read this record before they send anything: a
 * patient on the DND registry is not messaged, and a patient who switched a
 * channel off is not messaged on it. It is the clinic's record of the
 * patient's consent.
 */

type Preferences = {
  smsEnabled: boolean
  emailEnabled: boolean
  whatsappEnabled: boolean
  appointmentReminders: boolean
  paymentReminders: boolean
  promotionalMessages: boolean
  birthdayWishes: boolean
  preferredChannel: string
  dndRegistered: boolean
}

const DEFAULTS: Preferences = {
  smsEnabled: true,
  emailEnabled: true,
  whatsappEnabled: false,
  appointmentReminders: true,
  paymentReminders: true,
  promotionalMessages: true,
  birthdayWishes: true,
  preferredChannel: 'SMS',
  dndRegistered: false,
}

type Props = {
  patientId: string
}

export function CommunicationPreferencesCard({ patientId }: Props) {
  const { toast } = useToast()
  const t = useTranslations('patients.communication')
  const [preferences, setPreferences] = useState<Preferences>(DEFAULTS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const response = await fetch(`/api/patients/${patientId}/communication-preferences`)
    if (!response.ok) throw new Error('failed')
    const data = await response.json()
    const stored = data.preferences || {}
    return {
      smsEnabled: stored.smsEnabled ?? DEFAULTS.smsEnabled,
      emailEnabled: stored.emailEnabled ?? DEFAULTS.emailEnabled,
      whatsappEnabled: stored.whatsappEnabled ?? DEFAULTS.whatsappEnabled,
      appointmentReminders: stored.appointmentReminders ?? DEFAULTS.appointmentReminders,
      paymentReminders: stored.paymentReminders ?? DEFAULTS.paymentReminders,
      promotionalMessages: stored.promotionalMessages ?? DEFAULTS.promotionalMessages,
      birthdayWishes: stored.birthdayWishes ?? DEFAULTS.birthdayWishes,
      preferredChannel: stored.preferredChannel || DEFAULTS.preferredChannel,
      dndRegistered: stored.dndRegistered ?? DEFAULTS.dndRegistered,
    }
  }, [patientId])

  useEffect(() => {
    // The state is only set once the answer arrives, so the effect does not
    // render twice.
    let cancelled = false
    void (async () => {
      try {
        const stored = await load()
        if (!cancelled) setPreferences(stored)
      } catch {
        if (!cancelled) {
          toast({
            variant: 'destructive',
            title: t('errorTitle'),
            description: t('loadError'),
          })
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [load, toast, t])

  async function save() {
    setSaving(true)
    try {
      const response = await fetch(`/api/patients/${patientId}/communication-preferences`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preferences),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || t('saveError'))
      }
      toast({ title: t('saved'), description: t('savedDesc') })
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: t('errorTitle'),
        description: error.message || t('saveError'),
      })
    } finally {
      setSaving(false)
    }
  }

  const toggles: { key: keyof Preferences; label: string; description: string }[] = [
    { key: 'smsEnabled', label: t('smsEnabled'), description: t('smsEnabledDesc') },
    { key: 'emailEnabled', label: t('emailEnabled'), description: t('emailEnabledDesc') },
    { key: 'whatsappEnabled', label: t('whatsappEnabled'), description: t('whatsappEnabledDesc') },
    {
      key: 'appointmentReminders',
      label: t('appointmentReminders'),
      description: t('appointmentRemindersDesc'),
    },
    {
      key: 'paymentReminders',
      label: t('paymentReminders'),
      description: t('paymentRemindersDesc'),
    },
    {
      key: 'promotionalMessages',
      label: t('promotionalMessages'),
      description: t('promotionalMessagesDesc'),
    },
    { key: 'birthdayWishes', label: t('birthdayWishes'), description: t('birthdayWishesDesc') },
  ]

  return (
    <Card id="communication-preferences" className="scroll-mt-4">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex items-center justify-center h-24">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {toggles.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0"
              >
                <div>
                  <Label htmlFor={`pref-${item.key}`}>{item.label}</Label>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </div>
                <Switch
                  id={`pref-${item.key}`}
                  checked={preferences[item.key] as boolean}
                  onCheckedChange={(checked) =>
                    setPreferences((prev) => ({ ...prev, [item.key]: checked }))
                  }
                />
              </div>
            ))}

            <div className="flex items-center justify-between gap-4 border-t pt-3">
              <div>
                <Label htmlFor="pref-dndRegistered">{t('dndRegistered')}</Label>
                <p className="text-sm text-muted-foreground">{t('dndRegisteredDesc')}</p>
              </div>
              <Switch
                id="pref-dndRegistered"
                checked={preferences.dndRegistered}
                onCheckedChange={(checked) =>
                  setPreferences((prev) => ({ ...prev, dndRegistered: checked }))
                }
              />
            </div>

            <div className="flex justify-end">
              <Button onClick={save} disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t('saving')}
                  </>
                ) : (
                  <>
                    <Save className="mr-2 h-4 w-4" />
                    {t('save')}
                  </>
                )}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
