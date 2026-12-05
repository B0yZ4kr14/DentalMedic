import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import LoginPage from '@/app/(auth)/login/page'

vi.mock('@/lib/auth-client', () => ({
  signIn: { email: vi.fn() },
  oidcEnabled: false,
  signInWithOidc: vi.fn(),
}))

describe('Login page', () => {
  it('does not advertise demo credentials that may not exist in the database', () => {
    render(<LoginPage />)

    expect(screen.getByLabelText(/email/i)).toBeVisible()
    expect(screen.getByLabelText(/^password$/i)).toBeVisible()
    expect(screen.getByRole('link', { name: /sign up/i })).toHaveAttribute('href', '/signup')
    expect(screen.queryByText(/admin@demo-dental\.com|Admin@123/)).not.toBeInTheDocument()
    expect(screen.queryByText(/demo credentials/i)).not.toBeInTheDocument()
    expect(screen.getByLabelText(/email/i)).not.toHaveAttribute(
      'placeholder',
      'admin@demo-dental.com'
    )
  })
})
