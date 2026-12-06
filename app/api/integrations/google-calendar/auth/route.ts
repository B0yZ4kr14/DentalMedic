import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { getAuthUrl } from '@/lib/services/google-calendar'
import { translateError } from '@/lib/i18n/api-messages'
import { createOAuthState } from '@/lib/oauth-state'

// GET /api/integrations/google-calendar/auth — Redirect to Google OAuth
export async function GET(req: NextRequest) {
  const { error, session } = await requireAuthAndRole()
  if (error || !session) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  if (!process.env.GOOGLE_CALENDAR_CLIENT_ID) {
    return NextResponse.json(
      { error: await translateError('Google Calendar integration is not configured') },
      { status: 400 }
    )
  }

  // State carries userId + hospitalId for the callback, signed so that only
  // this server can have written it (see lib/oauth-state.ts).
  const state = createOAuthState({
    userId: session.user.id,
    hospitalId: session.user.hospitalId,
  })

  const authUrl = getAuthUrl(state)

  return NextResponse.json({ authUrl })
}
