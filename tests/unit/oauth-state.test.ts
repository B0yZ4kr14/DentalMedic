import { describe, it, expect } from 'vitest'
import { createHmac } from 'crypto'
import { createOAuthState, readOAuthState } from '@/lib/oauth-state'

const SECRET = process.env.NEXTAUTH_SECRET || 'test-secret-not-for-production'

/** A state written the old way: base64url JSON anyone could produce. */
function forgedState(payload: Record<string, unknown>) {
  return Buffer.from(JSON.stringify(payload)).toString('base64url')
}

/** A state signed with a secret that isn't this server's. */
function stateSignedWith(secret: string, payload: Record<string, unknown>) {
  const body = JSON.stringify(payload)
  const encoded = Buffer.from(body, 'utf8').toString('base64url')
  const signature = createHmac('sha256', secret).update(encoded).digest('base64url')
  return `${encoded}.${signature}`
}

describe('OAuth state', () => {
  it('carries the user and the clinic back', () => {
    const state = createOAuthState({ userId: 'user-1', hospitalId: 'hospital-1' })

    expect(readOAuthState(state)).toEqual({
      userId: 'user-1',
      hospitalId: 'hospital-1',
    })
  })

  it('is not a plain encoding of what it carries', () => {
    const state = createOAuthState({ userId: 'user-1', hospitalId: 'hospital-1' })

    expect(state).not.toContain('user-1')
    expect(state).not.toContain('hospital-1')
  })

  // The old format was base64url JSON anyone could write. A state naming
  // another user must not be accepted, or a callback could store someone
  // else's tokens against that user.
  it('refuses a forged state', () => {
    const forged = forgedState({ userId: 'victim', hospitalId: 'hospital-victim' })

    expect(readOAuthState(forged)).toBeNull()
  })

  it('refuses a state signed with another secret', () => {
    const foreign = stateSignedWith('another-secret', {
      userId: 'victim',
      hospitalId: 'hospital-victim',
      exp: Date.now() + 60_000,
    })

    expect(readOAuthState(foreign)).toBeNull()
  })

  it('refuses a state whose body was changed after signing', () => {
    const state = createOAuthState({ userId: 'user-1', hospitalId: 'hospital-1' })
    const [encoded, signature] = state.split('.')
    const tampered = `${encoded}.${signature.slice(0, -2)}xx`

    expect(readOAuthState(tampered)).toBeNull()
  })

  it('refuses an expired state', () => {
    const expired = stateSignedWith(SECRET, {
      userId: 'user-1',
      hospitalId: 'hospital-1',
      exp: Date.now() - 1000,
    })

    expect(readOAuthState(expired)).toBeNull()
  })

  it('refuses a state without the values the callback needs', () => {
    const empty = stateSignedWith(SECRET, { userId: '', hospitalId: '', exp: Date.now() + 60_000 })

    expect(readOAuthState(empty)).toBeNull()
  })

  it('refuses something that is not a state at all', () => {
    expect(readOAuthState('not-a-state')).toBeNull()
    expect(readOAuthState('')).toBeNull()
    expect(readOAuthState('a.b.c')).toBeNull()
  })
})
