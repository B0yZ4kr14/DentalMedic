// Password change, on top of Better Auth's own /change-password endpoint.
// Wired up in lib/auth.ts.
//
// There is no password reset by e-mail. The installation authenticates
// locally — user + password — and the clinic administrator is who sets a new
// password (Settings → Staff → the member). Better Auth refuses
// /request-password-reset with RESET_PASSWORD_DISABLED, so nothing can send a
// reset link by accident, and the app needs no SMTP server to run.

import { APIError } from 'better-auth/api'
import { prisma } from './prisma'
import { PasswordPolicyError, assertPasswordAllowed } from './password-policy.server'

async function hospitalOf(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { hospitalId: true } })
  return user?.hospitalId ?? null
}

/**
 * Before Better Auth sets a new password: it must follow the clinic's rules,
 * and a change must actually change it. Throws an APIError (400) otherwise.
 * `userId` is the signed-in user; a null one is left for Better Auth to
 * refuse.
 */
export async function checkNewPassword(args: {
  userId: string | null
  newPassword: unknown
  currentPassword?: unknown
}): Promise<void> {
  const { userId, newPassword, currentPassword } = args
  if (!userId || typeof newPassword !== 'string') return

  if (newPassword === currentPassword) {
    throw new APIError('BAD_REQUEST', {
      message: 'Choose a password different from your current one.',
      code: 'PASSWORD_UNCHANGED',
    })
  }

  const hospitalId = await hospitalOf(userId)
  if (!hospitalId) return
  try {
    await assertPasswordAllowed(hospitalId, newPassword)
  } catch (err) {
    if (err instanceof PasswordPolicyError) {
      throw new APIError('BAD_REQUEST', { message: err.message, code: err.code })
    }
    throw err
  }
}
