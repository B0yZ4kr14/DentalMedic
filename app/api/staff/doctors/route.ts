import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

// GET - List doctors only (for appointments)
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const doctors = await prisma.staff.findMany({
      where: {
        hospitalId,
        isActive: true,
        user: {
          role: 'DOCTOR',
          isActive: true,
        },
      },
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        specialization: true,
        phone: true,
        email: true,
      },
      orderBy: { firstName: 'asc' },
    })

    // A clinic that has not added a dentist yet still has to be able to book:
    // the administrator attends until someone is hired. Without this the
    // list is empty for a brand-new clinic, and the appointment form, the
    // queue and the treatment editor have nobody to choose.
    if (doctors.length === 0) {
      const staff = await prisma.staff.findMany({
        where: { hospitalId, isActive: true },
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          specialization: true,
          phone: true,
          email: true,
        },
        orderBy: { firstName: 'asc' },
      })

      return NextResponse.json({ doctors: staff, fallback: true })
    }

    return NextResponse.json({ doctors })
  } catch (error) {
    logger.error({ err: error }, 'Error fetching doctors:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch doctors') },
      { status: 500 }
    )
  }
}
