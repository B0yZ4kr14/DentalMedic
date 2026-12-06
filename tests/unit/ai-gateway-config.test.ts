// @ts-nocheck
/**
 * The AI layer can point at a different OpenAI-compatible gateway — OmniRoute
 * over the tailnet, a corporate proxy — without a code change:
 *
 *   OPENROUTER_BASE_URL   → the gateway's base URL
 *   AI_MODEL              → the model id for every tier
 *   AI_MODEL_<TIER>       → the model id for one tier
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const saved = {
  base: process.env.OPENROUTER_BASE_URL,
  model: process.env.AI_MODEL,
  chat: process.env.AI_MODEL_CHAT,
  clinical: process.env.AI_MODEL_CLINICAL,
}

function clearEnv() {
  delete process.env.OPENROUTER_BASE_URL
  delete process.env.AI_MODEL
  delete process.env.AI_MODEL_CHAT
  delete process.env.AI_MODEL_CLINICAL
}

describe('model overrides', () => {
  beforeEach(clearEnv)
  afterEach(() => {
    clearEnv()
    for (const [key, value] of Object.entries(saved)) {
      if (value !== undefined) process.env[key] = value
    }
  })

  it('keeps the OpenRouter ids when nothing is configured', async () => {
    const { getModelByTier, getModelForSkill } = await import('@/lib/ai/models')
    expect(getModelByTier('chat').model).toBe('google/gemini-2.5-flash-lite')
    expect(getModelByTier('clinical').model).toBe('anthropic/claude-opus-4.5')
    expect(getModelForSkill('treatment-advisor').model).toBe('anthropic/claude-opus-4.5')
  })

  it('overrides every tier with AI_MODEL', async () => {
    process.env.AI_MODEL = 'auto/best-reasoning'
    const { getModelByTier, getModelForSkill } = await import('@/lib/ai/models')
    expect(getModelByTier('chat').model).toBe('auto/best-reasoning')
    expect(getModelByTier('clinical').model).toBe('auto/best-reasoning')
    expect(getModelForSkill('clinic-analyst').model).toBe('auto/best-reasoning')
  })

  it('overrides a single tier with AI_MODEL_<TIER>', async () => {
    process.env.AI_MODEL = 'auto/best-reasoning'
    process.env.AI_MODEL_CHAT = 'auto/best-fast'
    const { getModelByTier } = await import('@/lib/ai/models')
    expect(getModelByTier('chat').model).toBe('auto/best-fast')
    expect(getModelByTier('reports').model).toBe('auto/best-reasoning')
  })

  it('keeps the tier parameters when only the model is overridden', async () => {
    process.env.AI_MODEL_CHAT = 'auto/best-fast'
    const { getModelByTier } = await import('@/lib/ai/models')
    const config = getModelByTier('chat')
    expect(config.maxTokens).toBe(4096)
    expect(config.temperature).toBe(0.7)
  })

  it('falls back to the default tier for an unknown tier', async () => {
    const { getModelByTier } = await import('@/lib/ai/models')
    expect(getModelByTier('does-not-exist').model).toBe('google/gemini-2.5-pro')
  })
})

describe('the OpenRouter provider talks to the configured gateway', () => {
  const savedKey = process.env.OPENROUTER_API_KEY

  beforeEach(() => {
    clearEnv()
    process.env.OPENROUTER_API_KEY = 'sk-test-key'
  })

  afterEach(() => {
    clearEnv()
    if (savedKey !== undefined) process.env.OPENROUTER_API_KEY = savedKey
    vi.unstubAllGlobals()
  })

  it('posts to OpenRouter by default', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'ok' } }], model: 'm' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const { complete } = await import('@/lib/ai/openrouter')
    await complete([{ role: 'user', content: 'hi' }], { model: 'auto/best-chat' })

    expect(fetchMock.mock.calls[0][0]).toBe('https://openrouter.ai/api/v1/chat/completions')
  })

  it('posts to OPENROUTER_BASE_URL when it is set', async () => {
    process.env.OPENROUTER_BASE_URL = 'https://d3ll3591.tailbda57.ts.net:8443/v1/'
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'ok' } }], model: 'm' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const { complete } = await import('@/lib/ai/openrouter')
    await complete([{ role: 'user', content: 'hi' }], { model: 'auto/best-chat' })

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://d3ll3591.tailbda57.ts.net:8443/v1/chat/completions'
    )
  })
})
