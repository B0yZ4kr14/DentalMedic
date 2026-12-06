// @ts-nocheck
// The access-help page, the retired reset link, change password, and the
// login link.
//
// There is no password reset by e-mail: /forgot-password explains that the
// clinic administrator sets the password, and /reset-password says the same
// for a link that is no longer valid.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import React from 'react'

const h = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  changePassword: vi.fn(),
  signOut: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  toast: vi.fn(),
  params: new URLSearchParams(),
}))

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    requestPasswordReset: h.requestPasswordReset,
    resetPassword: h.resetPassword,
    changePassword: h.changePassword,
  },
  signIn: { email: vi.fn() },
  signOut: h.signOut,
  oidcEnabled: false,
  signInWithOidc: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push, refresh: h.refresh, back: h.back, replace: vi.fn() }),
  useSearchParams: () => h.params,
}))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }))

import ForgotPasswordPage from '@/app/(auth)/forgot-password/page'
import ResetPasswordPage from '@/app/(auth)/reset-password/page'
import ChangePasswordPage from '@/app/(auth)/change-password/page'
import LoginPage from '@/app/(auth)/login/page'

const policy = {
  minLength: 10,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecialChars: false,
}
function policyApi(status = 200, body = { passwordPolicy: policy }) {
  global.fetch = vi.fn(async () => ({ ok: status < 400, status, json: async () => body }))
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  vi.clearAllMocks()
  h.params = new URLSearchParams()
  policyApi()
})

describe('login', () => {
  it('links to the access help', () => {
    render(<LoginPage />)
    expect(screen.getByRole('link', { name: 'Access help' })).toHaveAttribute(
      'href',
      '/forgot-password'
    )
  })
})

describe('/forgot-password', () => {
  it('sends no e-mail: it says who sets the password', () => {
    render(<ForgotPasswordPage />)

    expect(screen.getByText('Access to your account')).toBeInTheDocument()
    expect(screen.getByText('Ask your clinic administrator')).toBeInTheDocument()
    // No address field, no button that would send anything.
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send Reset Link' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login')
  })
})

describe('/reset-password', () => {
  it('explains that a reset link is no longer valid', () => {
    h.params = new URLSearchParams('token=tok123')
    render(<ResetPasswordPage />)

    expect(screen.getByText('This link is no longer valid')).toBeInTheDocument()
    expect(screen.getByText('Ask your clinic administrator')).toBeInTheDocument()
    // It never asks for a new password: the administrator sets it.
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login')
  })
})

describe('/change-password', () => {
  it('when required: explains why, changes it, and goes on to the dashboard', async () => {
    policyApi(200, { passwordPolicy: policy, mustChangePassword: true })
    h.changePassword.mockResolvedValue({ data: {}, error: null })
    render(<ChangePasswordPage />)

    expect(await screen.findByText('Choose your own password')).toBeInTheDocument()
    await screen.findByLabelText('Current password')
    type('Current password', 'Temp-from-admin1')
    type('New password', 'My-own-pass-1')
    type('Confirm new password', 'My-own-pass-1')
    fireEvent.click(screen.getByRole('button', { name: 'Change Password' }))

    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/dashboard'))
    expect(h.changePassword).toHaveBeenCalledWith({
      currentPassword: 'Temp-from-admin1',
      newPassword: 'My-own-pass-1',
      revokeOtherSessions: true,
    })
    expect(screen.getByRole('button', { name: 'Sign out instead' })).toBeInTheDocument()
  })

  it('explains a wrong current password, an unchanged one, and the clinic’s rules', async () => {
    render(<ChangePasswordPage />)
    await screen.findByLabelText('Current password')
    expect(screen.getByText('Change your password')).toBeInTheDocument()
    type('Current password', 'whatever')
    type('New password', 'My-own-pass-1')
    type('Confirm new password', 'My-own-pass-1')

    for (const [failure, message] of [
      [{ code: 'INVALID_PASSWORD', status: 400 }, 'Your current password is incorrect.'],
      [{ code: 'PASSWORD_UNCHANGED', status: 400 }, 'different from your current one'],
      [{ code: 'PASSWORD_POLICY', status: 400 }, "doesn't meet the rules"],
      [{ status: 429 }, 'Too many attempts'],
    ]) {
      h.changePassword.mockResolvedValueOnce({ error: failure })
      fireEvent.click(screen.getByRole('button', { name: 'Change Password' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(message)
    }
    expect(h.push).not.toHaveBeenCalled()
  })
})
