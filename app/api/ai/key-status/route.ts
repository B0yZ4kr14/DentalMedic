import { NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { getProviderName, isAIConfigured } from '@/lib/ai/provider'

/**
 * Reports whether the server has credentials configured for the active AI
 * provider, so the AI settings page can show a real "configured / missing"
 * status instead of "unknown". Secrets are never returned — only presence.
 */
export async function GET() {
  const { error } = await requireAuthAndRole()
  if (error) return error

  return NextResponse.json({ provider: getProviderName(), configured: isAIConfigured() })
}
