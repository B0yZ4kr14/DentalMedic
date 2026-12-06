import { createHmac, timingSafeEqual } from 'crypto'

// The OAuth `state` parameter: the value the provider hands back to the
// callback, and the only thing that ties that callback to the flow this
// server started.
//
// Unsigned base64 JSON does not tie anything: anyone can write a state naming
// another user, run their own authorisation against the provider, and land the
// callback with their own tokens stored against that user's calendar
// integration — the victim's calendar then syncs into the attacker's account.
// It is also replayable and never expires.
//
// The state is therefore signed with the server secret (HMAC-SHA256) and
// carries an expiry. The callback verifies the signature in constant time and
// refuses anything that doesn't check out.
//
// The same HMAC + timingSafeEqual pair signs the patient portal's OTP codes
// (lib/patient-auth.ts), so the convention here is the one already in the
// codebase.

const STATE_TTL_MS = 10 * 60 * 1000

// Resolved on use, not at import, because `next build` runs in production mode
// without secrets. The development fallback must never be used in production,
// where anyone who read this file could forge a state with it.
function secret(): string {
  const value = process.env.NEXTAUTH_SECRET
  if (value) return value
  if (process.env.NODE_ENV === 'production') throw new Error('NEXTAUTH_SECRET is not set')
  return 'oauth-state-secret'
}

function sign(encodedBody: string): string {
  return createHmac('sha256', secret()).update(encodedBody).digest('base64url')
}

export interface OAuthStatePayload {
  /** The staff member who started the authorisation. */
  userId: string
  /** The clinic that member belongs to. */
  hospitalId: string
}

/** Build the `state` to hand to the provider. */
export function createOAuthState(payload: OAuthStatePayload): string {
  const body = JSON.stringify({
    userId: payload.userId,
    hospitalId: payload.hospitalId,
    exp: Date.now() + STATE_TTL_MS,
  })
  const encoded = Buffer.from(body, 'utf8').toString('base64url')
  return `${encoded}.${sign(encoded)}`
}

/**
 * Verify a `state` the provider handed back. Returns null for anything that
 * wasn't signed by this server, has expired, or doesn't carry the two values
 * the callback needs.
 */
export function readOAuthState(state: string): OAuthStatePayload | null {
  const [encoded, signature] = state.split('.')
  if (!encoded || !signature) return null

  const expected = Buffer.from(sign(encoded))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null

  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  } catch {
    return null
  }

  const { userId, hospitalId, exp } = parsed
  if (typeof userId !== 'string' || typeof hospitalId !== 'string') return null
  if (!userId || !hospitalId) return null
  if (typeof exp !== 'number' || Date.now() > exp) return null

  return { userId, hospitalId }
}
