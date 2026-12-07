import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuthAndRole } from '@/lib/api-helpers'
import prisma from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

/**
 * The communication preferences of a patient.
 *
 * The messaging services read this record before they send anything: a
 * patient on the DND registry is not messaged, and a patient who switched a
 * channel off is not messaged on it. The record has to be writable, or the
 * clinic cannot honour a consent or a refusal.
 *
 * A patient without a record keeps the defaults: every channel on, not on the
 * DND registry.
 */

const preferencesSchema = z.object({
  smsEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  whatsappEnabled: z.boolean().optional(),
  appointmentReminders: z.boolean().optional(),
  paymentReminders: z.boolean().optional(),
  promotionalMessages: z.boolean().optional(),
  birthdayWishes: z.boolean().optional(),
  preferredLanguage: z.string().trim().min(2).max(10).optional(),
  preferredChannel: z.enum(['SMS', 'EMAIL', 'WHATSAPP', 'IN_APP']).optional(),
  dndRegistered: z.boolean().optional(),
  unsubscribedAt: z.coerce.date().nullable().optional(),
})

/**
 * GET /api/patients/[id]/communication-preferences
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params

    const patient = await prisma.patient.findFirst({
      where: { id, hospitalId },
      select: { id: true },
    })
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }

    const preferences = await prisma.patientCommunicationPreference.findUnique({
      where: { patientId: id },
    })

    return NextResponse.json({
      preferences: preferences ?? {
        patientId: id,
        smsEnabled: true,
        emailEnabled: true,
        whatsappEnabled: false,
        appointmentReminders: true,
        paymentReminders: true,
        promotionalMessages: true,
        birthdayWishes: true,
        preferredLanguage: 'en',
        preferredChannel: 'SMS',
        dndRegistered: false,
        unsubscribedAt: null,
        stored: false,
      },
    })
  } catch (error: any) {
    logger.error({ err: error }, 'Get communication preferences error:')
    return NextResponse.json(
      { error: await translateError('Failed to get the communication preferences') },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/patients/[id]/communication-preferences
 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params

    const patient = await prisma.patient.findFirst({
      where: { id, hospitalId },
      select: { id: true },
    })
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }

    const body = await req.json()
    const parsed = preferencesSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid input',
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
        { status: 400 }
      )
    }

    const preferences = await prisma.patientCommunicationPreference.upsert({
      where: { patientId: id },
      create: { patientId: id, ...parsed.data },
      update: parsed.data,
    })

    return NextResponse.json({ success: true, preferences })
  } catch (error: any) {
    logger.error({ err: error }, 'Update communication preferences error:')
    return NextResponse.json(
      { error: await translateError('Failed to save the communication preferences') },
      { status: 500 }
    )
  }
}
