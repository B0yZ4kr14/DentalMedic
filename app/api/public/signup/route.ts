import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { generateUniqueSlug, PLAN_LIMITS } from '@/lib/api-helpers'
import { Plan, Role } from '@/lib/generated/prisma/enums'
import { logger } from '@/lib/logger'
import { syncCredentialAccount } from '@/lib/auth-credentials'
import { translateError } from '@/lib/i18n/api-messages'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

const signupSchema = z.object({
  hospitalName: z.string().min(2, 'Hospital name must be at least 2 characters'),
  adminName: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email address'),
  phone: z.string().min(10, 'Phone number must be at least 10 digits'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

// Creating a clinic is public, so it has to be throttled: every call writes
// a hospital, a user, a staff member and a credential, and hashes a
// password. A script would otherwise fill the database and burn CPU.
//
// Thirty an hour per address: enough for a clinic trying the product (and
// for the installation's own smoke test), far from enough for a flood. The
// counter lives in the app process, so it starts fresh on every restart.
const MAX_SIGNUPS_PER_IP = 30
const SIGNUP_WINDOW_MS = 60 * 60 * 1000

export async function POST(request: NextRequest) {
  try {
    const limit = await checkRateLimit(
      `signup:${getClientIp(request)}`,
      MAX_SIGNUPS_PER_IP,
      SIGNUP_WINDOW_MS
    )
    if (!limit.allowed) {
      return NextResponse.json(
        { error: await translateError('Too many requests. Please try again later.') },
        { status: 429, headers: { 'Retry-After': String(Math.ceil(limit.retryAfterMs / 1000)) } }
      )
    }

    const body = await request.json()
    const validated = signupSchema.safeParse(body)

    if (!validated.success) {
      return NextResponse.json(
        { error: await translateError('Validation failed'), details: validated.error.flatten() },
        { status: 400 }
      )
    }

    const { hospitalName, adminName, email, phone, password } = validated.data

    // Check if email already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    })

    if (existingUser) {
      return NextResponse.json(
        { error: await translateError('An account with this email already exists') },
        { status: 409 }
      )
    }

    // Generate unique slug for the hospital
    const slug = await generateUniqueSlug(hospitalName)

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10)

    // No verification token: this installation authenticates locally (user +
    // password) and the new administrator is signed in by the page that calls
    // this route. Nothing has to be confirmed by e-mail.

    // Create hospital and admin user in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // Self-hosted: no plan tiers, so every clinic is unlimited.
      const hospital = await tx.hospital.create({
        data: {
          name: hospitalName,
          slug,
          email,
          phone,
          plan: Plan.SELF_HOSTED,
          isActive: true,
          onboardingCompleted: false,
          patientLimit: PLAN_LIMITS.SELF_HOSTED.patientLimit,
          staffLimit: PLAN_LIMITS.SELF_HOSTED.staffLimit,
          storageLimitMb: PLAN_LIMITS.SELF_HOSTED.storageLimitMb,
        },
      })

      // Create the admin user
      const user = await tx.user.create({
        data: {
          email,
          name: adminName,
          password: hashedPassword,
          phone,
          role: Role.ADMIN,
          isActive: true,
          isHospitalAdmin: true,
          hospitalId: hospital.id,
          staff: {
            create: {
              employeeId: 'EMP001',
              firstName: adminName.split(' ')[0],
              lastName: adminName.split(' ').slice(1).join(' ') || '',
              email,
              phone,
              hospitalId: hospital.id,
            },
          },
        },
      })
      await syncCredentialAccount(tx, user.id, hashedPassword)

      return { hospital, user }
    })

    return NextResponse.json({
      success: true,
      message: 'Account created successfully.',
      hospitalId: result.hospital.id,
      // The account is ready to use: the caller signs it in.
      signedIn: true,
    })
  } catch (error) {
    logger.error({ err: error }, 'Signup error:')
    return NextResponse.json(
      { error: await translateError('An error occurred during signup. Please try again.') },
      { status: 500 }
    )
  }
}
