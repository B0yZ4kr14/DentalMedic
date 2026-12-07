'use client'

import { useEffect, useState } from 'react'

/**
 * Whether this installation has an AI provider configured.
 *
 * The AI layer is optional: a self-hosted clinic without an API key still
 * runs, but every AI call answers 503 and the browser logs the failure. The
 * panels that are purely AI-driven use this hook to stay out of the way
 * instead of calling an endpoint that cannot succeed.
 *
 * The answer is cached for the lifetime of the tab — it cannot change while
 * the app is open, because the credentials live in the server environment.
 */
let cached: Promise<boolean> | null = null

function fetchAvailability(): Promise<boolean> {
  if (!cached) {
    cached = fetch('/api/ai/key-status')
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => Boolean(body?.configured))
      .catch(() => false)
  }
  return cached
}

/**
 * `null` until the answer arrives, so a panel can stay in its loading state
 * instead of flashing in and out.
 */
export function useAiAvailable(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null)

  useEffect(() => {
    let active = true
    fetchAvailability().then((configured) => {
      if (active) setAvailable(configured)
    })
    return () => {
      active = false
    }
  }, [])

  return available
}
