'use client'

import { useEffect, useState } from 'react'
import { DEFAULT_PASSWORD_POLICY, type PasswordPolicy } from '@/lib/password-policy'

export interface PasswordPolicyState {
  status: 'loading' | 'ready' | 'invalid'
  policy: PasswordPolicy
  /** Signed in and required to choose a new password now. */
  mustChangePassword: boolean
}

/**
 * The password rules for whoever is choosing a new password: the signed-in
 * user's clinic. If the rules can't be loaded the defaults are shown; the
 * server checks the real ones either way.
 */
export function usePasswordPolicy(): PasswordPolicyState {
  const [state, setState] = useState<PasswordPolicyState>({
    status: 'loading',
    policy: DEFAULT_PASSWORD_POLICY,
    mustChangePassword: false,
  })

  useEffect(() => {
    let cancelled = false
    fetch('/api/password-policy')
      .then(async (res) => {
        if (cancelled) return
        const data = res.ok ? await res.json() : {}
        if (cancelled) return
        setState({
          status: 'ready',
          policy: data.passwordPolicy ?? DEFAULT_PASSWORD_POLICY,
          mustChangePassword: !!data.mustChangePassword,
        })
      })
      .catch(() => {
        if (!cancelled) setState((s) => ({ ...s, status: 'ready' }))
      })
    return () => {
      cancelled = true
    }
  }, [])

  return state
}
