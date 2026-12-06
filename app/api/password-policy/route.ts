import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getPasswordPolicy } from '@/lib/password-policy.server'
import { translateError } from '@/lib/i18n/api-messages'

/**
 * GET /api/password-policy
 * The password rules that apply to someone choosing a new password: the
 * signed-in user's, with whether they must change it now. It reads the session
 * directly so it still works while a change is required (the usual API
 * helpers refuse until then).
 *
 * There is no reset-token variant: passwords are reset by the clinic
 * administrator, not by a link in an e-mail.
 */
export async function GET(req: NextRequest) {
  const session = await auth.api.getSession({ headers: req.headers })
  if (!session?.user)
    return NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { hospitalId: true, mustChangePassword: true },
  })
  if (!user)
    return NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })

  return NextResponse.json({
    passwordPolicy: await getPasswordPolicy(user.hospitalId),
    mustChangePassword: user.mustChangePassword,
  })
}
