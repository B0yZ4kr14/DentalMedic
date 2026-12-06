import { describe, it, expect, vi, beforeEach } from 'vitest'
import prisma from '@/tests/__mocks__/prisma'
import { createOAuthState } from '@/lib/oauth-state'

vi.mock('@/lib/prisma', () => ({ prisma, default: prisma }))

vi.mock('@/lib/services/google-calendar', () => ({
  exchangeCodeForTokens: vi.fn(),
  listCalendars: vi.fn(),
  getAuthUrl: vi.fn(),
}))

vi.mock('@/lib/services/outlook-calendar', () => ({
  exchangeCodeForTokens: vi.fn(),
  listCalendars: vi.fn(),
  getAuthUrl: vi.fn(),
}))

const googleCallback = await import('@/app/api/integrations/google-calendar/callback/route')
const outlookCallback = await import('@/app/api/integrations/outlook-calendar/callback/route')
const { exchangeCodeForTokens: googleTokens } = await import('@/lib/services/google-calendar')
const { exchangeCodeForTokens: outlookTokens } = await import('@/lib/services/outlook-calendar')

function makeRequest(search: Record<string, string>) {
  const url = new URL('http://localhost/api/integrations/google-calendar/callback')
  Object.entries(search).forEach(([k, v]) => url.searchParams.set(k, v))
  return { url: url.toString(), nextUrl: { searchParams: url.searchParams } } as any
}

const ctx = { params: Promise.resolve({}) }

describe('Calendar OAuth callbacks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(prisma.user.findFirst).mockResolvedValue({ id: 'user-1' } as any)
    vi.mocked(prisma.calendarIntegration.upsert).mockResolvedValue({} as any)
    vi.mocked(googleTokens).mockResolvedValue({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    } as any)
    vi.mocked(outlookTokens).mockResolvedValue({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    } as any)
  })

  it('refuses a state this server did not write', async () => {
    const forged = Buffer.from(
      JSON.stringify({ userId: 'victim', hospitalId: 'hospital-victim' })
    ).toString('base64url')

    const res = await googleCallback.GET(makeRequest({ code: 'code-1', state: forged }), ctx)

    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('error=invalid_state')
    expect(googleTokens).not.toHaveBeenCalled()
    expect(prisma.calendarIntegration.upsert).not.toHaveBeenCalled()
  })

  it('refuses a state that names a user of another clinic', async () => {
    const state = createOAuthState({ userId: 'user-1', hospitalId: 'hospital-1' })
    vi.mocked(prisma.user.findFirst).mockResolvedValue(null)

    const res = await googleCallback.GET(makeRequest({ code: 'code-1', state }), ctx)

    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('error=invalid_state')
    expect(prisma.calendarIntegration.upsert).not.toHaveBeenCalled()
  })

  it('stores the tokens against the user the state names', async () => {
    const state = createOAuthState({ userId: 'user-1', hospitalId: 'hospital-1' })

    const res = await googleCallback.GET(makeRequest({ code: 'code-1', state }), ctx)

    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('success=connected')
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { id: 'user-1', hospitalId: 'hospital-1' },
      select: { id: true },
    })
    expect(prisma.calendarIntegration.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_provider: { userId: 'user-1', provider: 'GOOGLE' } },
      })
    )
  })

  it('refuses a forged state on the Outlook callback too', async () => {
    const forged = Buffer.from(
      JSON.stringify({ userId: 'victim', hospitalId: 'hospital-victim' })
    ).toString('base64url')

    const res = await outlookCallback.GET(makeRequest({ code: 'code-1', state: forged }), ctx)

    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('error=invalid_state')
    expect(outlookTokens).not.toHaveBeenCalled()
    expect(prisma.calendarIntegration.upsert).not.toHaveBeenCalled()
  })
})
