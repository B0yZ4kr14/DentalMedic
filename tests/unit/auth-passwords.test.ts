// The password rules Better Auth is given before it sets a new password
// (lib/auth-passwords).
//
// There is no reset path here any more: the clinic administrator sets a new
// password, and the person changes it themselves at their next sign-in.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import prisma from '@/tests/__mocks__/prisma'

vi.mock('@/lib/prisma', () => ({ prisma, default: prisma }))

import { checkNewPassword } from '@/lib/auth-passwords'

const db = prisma as any

beforeEach(() => {
  vi.clearAllMocks()
  db.user.findUnique.mockResolvedValue({ hospitalId: 'h1' })
  db.setting.findMany.mockResolvedValue([])
})

describe('checkNewPassword (before Better Auth sets it)', () => {
  it('refuses a new password that breaks the clinic’s rules', async () => {
    await expect(
      checkNewPassword({
        userId: 'u1',
        newPassword: 'weakpass',
        currentPassword: 'Old1!pass',
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      body: expect.objectContaining({
        code: 'PASSWORD_POLICY',
        message: 'Password must include an uppercase letter, a number and a symbol.',
      }),
    })
    expect(db.setting.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ hospitalId: 'h1', category: 'security' }),
      })
    )
  })

  it('applies the clinic’s saved rules', async () => {
    db.setting.findMany.mockResolvedValue([{ key: 'passwordMinLength', value: '14' }])
    await expect(
      checkNewPassword({ userId: 'u1', newPassword: 'Short1!pass' })
    ).rejects.toMatchObject({ body: expect.objectContaining({ code: 'PASSWORD_POLICY' }) })
    await expect(
      checkNewPassword({ userId: 'u1', newPassword: 'Long-enough-1-Pass' })
    ).resolves.toBeUndefined()
  })

  it('refuses a "change" to the same password', async () => {
    await expect(
      checkNewPassword({
        userId: 'u1',
        newPassword: 'Same1!pass',
        currentPassword: 'Same1!pass',
      })
    ).rejects.toMatchObject({ body: expect.objectContaining({ code: 'PASSWORD_UNCHANGED' }) })
  })

  it('leaves an unknown user to Better Auth', async () => {
    await expect(checkNewPassword({ userId: null, newPassword: 'x' })).resolves.toBeUndefined()
    expect(db.setting.findMany).not.toHaveBeenCalled()
  })
})
