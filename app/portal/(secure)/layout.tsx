import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { getAuthenticatedPatient } from '@/lib/patient-auth'
import { prisma } from '@/lib/prisma'
import { PortalShell } from '@/components/portal/portal-shell'
import { ClinicLocaleProvider } from '@/components/i18n/clinic-locale-provider'

// The tab title follows the patient's locale, like the rest of the portal.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('portal.login')
  return { title: t('title') }
}

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const patient = await getAuthenticatedPatient()

  if (!patient) {
    redirect('/portal/login')
  }

  const hospital = await prisma.hospital.findUnique({
    where: { id: patient.hospitalId },
    select: {
      name: true,
      logo: true,
      phone: true,
      email: true,
      slug: true,
      currency: true,
      timezone: true,
      country: true,
    },
  })

  if (!hospital) {
    redirect('/portal/login')
  }

  return (
    <ClinicLocaleProvider
      currency={hospital.currency}
      timezone={hospital.timezone}
      country={hospital.country}
    >
      <PortalShell
        patient={{
          name: `${patient.firstName} ${patient.lastName}`,
          patientId: patient.patientId,
          phone: patient.phone,
        }}
        hospital={{
          name: hospital.name,
          logo: hospital.logo,
          slug: hospital.slug,
        }}
      >
        {children}
      </PortalShell>
    </ClinicLocaleProvider>
  )
}
