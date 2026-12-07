import { NextRequest, NextResponse } from 'next/server'
import { zodErrorResponse } from '@/lib/api-validation'
import { requireAuthAndRole } from '@/lib/api-helpers'

import { smsService } from '@/lib/services/sms.service'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

const bulkSMSSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  recipients: z
    .array(
      z.object({
        phone: z.string().min(10),
        message: z.string().min(1).max(500),
        patientId: z.string().optional(),
      })
    )
    .min(1)
    .max(100),
  templateId: z.string().optional(),
})

// POST /api/communications/sms/bulk - Send bulk SMS
export async function POST(req: NextRequest) {
  const { error, hospitalId, user } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const body = await req.json()
    const data = bulkSMSSchema.parse(body)

    // The campaign is recorded before the sending starts, so a run that
    // fails half way still leaves a trace. Without this the campaigns in the
    // communications analysis are always empty.
    const campaign = await prisma.bulkCommunication.create({
      data: {
        hospitalId,
        name: data.name || `SMS to ${data.recipients.length} recipients`,
        channel: 'SMS',
        templateId: data.templateId,
        recipientCount: data.recipients.length,
        status: 'IN_PROGRESS',
        startedAt: new Date(),
        createdBy: user?.id,
      },
    })

    const results = await smsService.sendBulkSMS(
      data.recipients.map((r) => ({
        phone: r.phone,
        message: r.message,
        patientId: r.patientId,
        templateId: data.templateId,
        hospitalId,
      }))
    )

    const successCount = results.filter((r) => r).length
    const failedCount = results.length - successCount

    await prisma.bulkCommunication.update({
      where: { id: campaign.id },
      data: {
        status: failedCount === 0 ? 'COMPLETED' : 'FAILED',
        sentCount: successCount,
        failedCount,
        completedAt: new Date(),
      },
    })

    return NextResponse.json({
      success: true,
      campaignId: campaign.id,
      totalRecipients: results.length,
      successCount,
      failedCount,
      results,
    })
  } catch (error: any) {
    // A body that does not fit the schema is the caller's mistake: 400, not 500.
    const validationError = zodErrorResponse(error)
    if (validationError) return validationError
    logger.error({ err: error }, 'Bulk SMS send error:')
    return NextResponse.json(
      { error: await translateError(error.message || 'Failed to send bulk SMS') },
      { status: 500 }
    )
  }
}
