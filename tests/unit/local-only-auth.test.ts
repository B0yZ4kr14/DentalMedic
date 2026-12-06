// @ts-nocheck
/**
 * This installation authenticates locally: user + password, no e-mail.
 *
 * These tests pin the three things that make that true — Better Auth refuses
 * to send a reset link, the e-mail flows are gone from the code, and the
 * outgoing e-mail can be switched off without breaking the operations that
 * would otherwise fire it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const repo = join(__dirname, '..', '..')

const read = (relative: string) => readFileSync(join(repo, relative), 'utf8')

// ── The e-mail switch ───────────────────────────────────────────────────────

describe('the e-mail switch', () => {
  const original = process.env.EMAIL_ENABLED
  afterEach(() => {
    if (original === undefined) delete process.env.EMAIL_ENABLED
    else process.env.EMAIL_ENABLED = original
  })

  it('is on by default: an installation with SMTP and no opinion keeps sending', async () => {
    delete process.env.EMAIL_ENABLED
    const { emailEnabled } = await import('@/lib/email-enabled')
    expect(emailEnabled()).toBe(true)
  })

  it('is off when EMAIL_ENABLED=false', async () => {
    process.env.EMAIL_ENABLED = 'false'
    const { emailEnabled } = await import('@/lib/email-enabled')
    expect(emailEnabled()).toBe(false)
  })
})

// ── The email service refuses to send when it is off ───────────────────────

describe('the email service, with e-mail switched off', () => {
  beforeEach(() => {
    vi.resetModules()
    process.env.EMAIL_ENABLED = 'false'
  })
  afterEach(() => {
    delete process.env.EMAIL_ENABLED
  })

  it('refuses to queue a message, and says why', async () => {
    vi.doMock('@/lib/prisma', () => {
      const mock = {
        setting: { findMany: vi.fn().mockResolvedValue([]) },
        emailLog: { create: vi.fn(), update: vi.fn() },
        patientCommunicationPreference: { findUnique: vi.fn() },
      }
      return { default: mock, prisma: mock }
    })
    const { emailService } = await import('@/lib/services/email.service')

    await expect(
      emailService.sendEmail({ hospitalId: 'h1', to: 'a@b.test', subject: 's', body: 'b' })
    ).rejects.toThrow(/disabled/i)

    // Nothing was queued.
    const mock = (await import('@/lib/prisma')).default
    expect(mock.emailLog.create).not.toHaveBeenCalled()
  })

  it('closes a log row with the reason instead of leaving it pending', async () => {
    const update = vi.fn()
    vi.doMock('@/lib/prisma', () => {
      const mock = {
        setting: { findMany: vi.fn().mockResolvedValue([]) },
        emailLog: { create: vi.fn(), update },
        patientCommunicationPreference: { findUnique: vi.fn() },
      }
      return { default: mock, prisma: mock }
    })
    const { emailService } = await import('@/lib/services/email.service')

    await emailService.dispatchLog('log-1', {
      hospitalId: 'h1',
      to: 'a@b.test',
      subject: 's',
      body: 'b',
    })

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'log-1' },
        data: expect.objectContaining({ status: 'CANCELLED' }),
      })
    )
  })

  it('refuses to initialise the SMTP connection', async () => {
    vi.doMock('@/lib/prisma', () => {
      const mock = {
        setting: { findMany: vi.fn().mockResolvedValue([]) },
        emailLog: { create: vi.fn(), update: vi.fn() },
        patientCommunicationPreference: { findUnique: vi.fn() },
      }
      return { default: mock, prisma: mock }
    })
    const { emailService } = await import('@/lib/services/email.service')
    await expect(emailService.initialize('h1')).rejects.toThrow(/disabled/i)
  })
})

// ── Better Auth has no reset-by-e-mail ─────────────────────────────────────

describe('Better Auth', () => {
  it('is not given a sendResetPassword function', () => {
    const source = read('lib/auth.ts')
    // Not wired into the config (the comment above mentions it on purpose).
    expect(source).not.toContain('sendResetPassword:')
    expect(source).not.toContain('onPasswordReset:')
  })

  it('refuses the reset endpoint: Better Auth answers RESET_PASSWORD_DISABLED', () => {
    // Without `sendResetPassword`, Better Auth's own route throws this.
    const betterAuth = read('node_modules/better-auth/dist/api/routes/password.mjs')
    expect(betterAuth).toContain('RESET_PASSWORD_DISABLED')
  })
})

// ── The e-mail authentication flows are gone ───────────────────────────────

describe('the e-mail authentication flows', () => {
  it('has no reset, verification or invitation route or page', () => {
    const gone = [
      'app/(auth)/verify-email/page.tsx',
      'app/(auth)/forgot-password/page.tsx.orig',
      'app/(auth)/invite/accept/page.tsx',
      'app/(dashboard)/staff/invites/page.tsx',
      'app/api/public/verify-email/route.ts',
      'app/api/public/invite/accept/route.ts',
      'app/api/staff-invites/route.ts',
      'app/api/staff-invites/[id]/route.ts',
      'lib/email-helpers.ts',
    ]
    for (const file of gone) {
      expect(existsSync(join(repo, file)), file).toBe(false)
    }
  })

  it('no longer sends a password reset, a verification or an invitation', () => {
    const source = read('lib/auth.ts') + read('lib/auth-passwords.ts')
    expect(source).not.toContain('sendResetLink')
    expect(source).not.toContain('sendPasswordResetEmail')
    expect(source).not.toContain('sendVerificationEmail')
    expect(source).not.toContain('sendInviteEmail')
  })

  it('creates the clinic without a verification token', () => {
    const source = read('app/api/public/signup/route.ts')
    expect(source).not.toContain('emailVerificationToken')
    expect(source).not.toContain('sendVerificationEmail')
  })

  it('keeps the two ways a password is set: the administrator sets it', () => {
    // Staff accounts are created with a temporary password…
    const staff = read('app/api/staff/route.ts')
    expect(staff).toContain('mustChangePassword: true')
    expect(staff).toContain('syncCredentialAccount')
    // …and the administrator can set a new one at any time.
    const member = read('app/api/staff/[id]/route.ts')
    expect(member).toContain('newPassword')
  })

  it('offers no invitation in the menu', () => {
    expect(read('config/nav.ts')).not.toContain("'Invites'")
  })

  it('sends nobody to a page that no longer exists', () => {
    for (const locale of ['en-US', 'en-IN', 'de-DE', 'pt-BR']) {
      const data = JSON.parse(read(`messages/${locale}.json`))
      const links: string[] = []
      const walk = (node: unknown) => {
        if (Array.isArray(node)) return node.forEach(walk)
        if (node && typeof node === 'object') {
          for (const [key, value] of Object.entries(node)) {
            if (key === 'href' && typeof value === 'string') links.push(value)
            walk(value)
          }
        }
      }
      walk(data)
      for (const href of links) {
        expect(href, locale).not.toBe('/staff/invites')
        expect(href, locale).not.toBe('/verify-email')
        expect(href, locale).not.toBe('/invite/accept')
      }
    }
  })

  it('does not teach the invitation any more', () => {
    for (const locale of ['en-US', 'en-IN', 'de-DE', 'pt-BR']) {
      const data = JSON.parse(read(`messages/${locale}.json`))
      const guide = data.settings.setupGuide.sections.staff.guides[1]
      expect(guide.link.href, locale).toBe('/staff')
      expect(JSON.stringify(guide), locale).not.toMatch(/invit/i)
    }
  })
})

// ── The catalogues no longer carry the removed flows ───────────────────────

describe('the catalogues', () => {
  it('have no invitation, verification or reset-by-e-mail strings', () => {
    for (const locale of ['en-US', 'en-IN', 'de-DE', 'pt-BR']) {
      const data = JSON.parse(read(`messages/${locale}.json`))
      expect(data.auth.invite, locale).toBeUndefined()
      expect(data.auth.verifyEmail, locale).toBeUndefined()
      expect(data.staff?.invites, locale).toBeUndefined()
      expect(data.nav.Invites, locale).toBeUndefined()
      // The access help replaced the "forgot password" wording.
      expect(data.auth.login.forgotPassword, locale).toBeUndefined()
      expect(data.auth.login.accessHelp, locale).toBeTruthy()
      expect(data.auth.forgot.adminBody, locale).toBeTruthy()
    }
  })
})
