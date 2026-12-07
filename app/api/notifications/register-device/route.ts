import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

const registerSchema = z.object({
  token: z.string().min(1, 'Push token is required'),
  platform: z.enum(['ios', 'android', 'web']),
  deviceName: z.string().optional(),
})

// Register a device for push notifications
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession()
    if (!session?.user) {
      return NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    }

    const body = await req.json()
    const validated = registerSchema.safeParse(body)

    if (!validated.success) {
      return NextResponse.json(
        { error: await translateError('Invalid request'), details: validated.error.flatten() },
        { status: 400 }
      )
    }

    const { token, platform, deviceName } = validated.data
    // hospitalId is a Better Auth additionalField not reflected in the inferred
    // session type, so narrow through unknown.
    const su = session.user as unknown as { id: string; hospitalId: string }

    // The registration belongs to the clinic. The upsert is keyed by the pair
    // (clinic, token): a token on its own identifies the device, and the same
    // physical device can be registered by the people of two clinics. Keyed by
    // the token alone, the upsert rewrote the clinic and the user of whoever
    // had registered it first.
    await prisma.pushDevice.upsert({
      where: {
        hospitalId_token: {
          hospitalId: su.hospitalId,
          token,
        },
      },
      update: {
        platform,
        deviceName: deviceName || null,
        userId: su.id,
        isActive: true,
        updatedAt: new Date(),
      },
      create: {
        token,
        platform,
        deviceName: deviceName || null,
        userId: su.id,
        hospitalId: su.hospitalId,
        isActive: true,
      },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Device registration error:')
    return NextResponse.json(
      { error: await translateError('Failed to register device') },
      { status: 500 }
    )
  }
}

// Unregister device (on logout)
export async function DELETE(req: NextRequest) {
  try {
    const session = await getServerSession()
    if (!session?.user) {
      return NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const token = searchParams.get('token')

    if (!token) {
      return NextResponse.json(
        { error: await translateError('Token is required') },
        { status: 400 }
      )
    }

    await prisma.pushDevice.updateMany({
      where: {
        token,
        userId: session.user.id as string,
        hospitalId: (session.user as unknown as { hospitalId: string }).hospitalId,
      },
      data: {
        isActive: false,
      },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Device unregister error:')
    return NextResponse.json(
      { error: await translateError('Failed to unregister device') },
      { status: 500 }
    )
  }
}
