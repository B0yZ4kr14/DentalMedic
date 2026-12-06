import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

/**
 * POST /api/devices/data — Receive sensor data from a device
 *
 * The caller is a member of staff of the clinic the device belongs to, and
 * the device is looked up within that clinic: the endpoint used to accept
 * any device id from anyone, which let a stranger write readings and flip
 * the status of another clinic's equipment.
 *
 * A per-device API key would be the right shape for a real device fleet
 * posting on its own; the Device model has no key column yet, so until it
 * does this endpoint is staff-only, like the read beside it.
 */
export async function POST(request: NextRequest) {
  try {
    const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
    if (error || !hospitalId) {
      return (
        error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
      )
    }

    const body = await request.json()
    const { deviceId, data, eventType } = body

    if (!deviceId || !data) {
      return NextResponse.json(
        { error: await translateError('deviceId and data are required') },
        { status: 400 }
      )
    }

    // Verify the device belongs to this clinic
    const device = await prisma.device.findFirst({
      where: { id: deviceId, hospitalId },
    })
    if (!device) {
      return NextResponse.json({ error: await translateError('Device not found') }, { status: 404 })
    }

    // Record data log
    const log = await prisma.deviceDataLog.create({
      data: {
        deviceId,
        data,
        eventType: eventType || 'READING',
      },
    })

    // Update device last ping and status
    await prisma.device.update({
      where: { id: deviceId },
      data: {
        lastPingAt: new Date(),
        status: eventType === 'ERROR' ? 'ERROR' : 'ONLINE',
      },
    })

    return NextResponse.json({ id: log.id, recorded: true }, { status: 201 })
  } catch (err) {
    logger.error({ err }, 'Device data ingestion error:')
    return NextResponse.json(
      { error: await translateError('Failed to record device data') },
      { status: 500 }
    )
  }
}

/**
 * GET /api/devices/data — Retrieve data logs for a device
 */
export async function GET(request: NextRequest) {
  try {
    const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
    if (error) return error

    const { searchParams } = new URL(request.url)
    const deviceId = searchParams.get('deviceId')
    const limit = parseInt(searchParams.get('limit') || '50')
    const eventType = searchParams.get('eventType')

    if (!deviceId) {
      return NextResponse.json(
        { error: await translateError('deviceId is required') },
        { status: 400 }
      )
    }

    // Verify device belongs to this hospital
    const device = await prisma.device.findFirst({
      where: { id: deviceId, hospitalId: hospitalId! },
    })
    if (!device) {
      return NextResponse.json({ error: await translateError('Device not found') }, { status: 404 })
    }

    const where: Record<string, unknown> = { deviceId }
    if (eventType) where.eventType = eventType

    const logs = await prisma.deviceDataLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: Math.min(limit, 200),
    })

    return NextResponse.json({ logs, total: logs.length })
  } catch (err) {
    logger.error({ err }, 'Device data fetch error:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch device data') },
      { status: 500 }
    )
  }
}
