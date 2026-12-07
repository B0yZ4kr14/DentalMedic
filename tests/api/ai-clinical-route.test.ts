import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import prisma from '@/tests/__mocks__/prisma'

const mockAuth = vi.hoisted(() => ({
  requireAuthAndRole: vi.fn(),
}))

const mockComplete = vi.hoisted(() => vi.fn())
const mockIsAIConfigured = vi.hoisted(() => vi.fn())

vi.mock('@/lib/api-helpers', () => mockAuth)
vi.mock('@/lib/prisma', () => ({ prisma, default: prisma }))
vi.mock('@/lib/ai/openrouter', () => ({
  complete: mockComplete,
  extractJSON: (text: string) => text,
}))
vi.mock('@/lib/ai/provider', () => ({
  isAIConfigured: mockIsAIConfigured,
}))

const { POST } = await import('@/app/api/ai/clinical/route')

function makeRequest(body: unknown) {
  return new Request('http://localhost/api/ai/clinical', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  }) as any
}

describe('POST /api/ai/clinical', () => {
  const originalKey = process.env.OPENROUTER_API_KEY

  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth.requireAuthAndRole.mockResolvedValue({
      error: null,
      hospitalId: 'hospital-1',
      session: { user: { id: 'user-1', role: 'ADMIN' } },
    })
    mockIsAIConfigured.mockReturnValue(true)
  })

  afterEach(() => {
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = originalKey
  })

  it('answers 503 when the AI provider has no credentials', async () => {
    mockIsAIConfigured.mockReturnValue(false)
    mockComplete.mockRejectedValue(new Error('OPENROUTER_API_KEY is not set.'))

    const response = await POST(makeRequest({ type: 'clinical_notes', briefNotes: 'x' }))

    expect(response.status).toBe(503)
    const body = await response.json()
    expect(body.error).toBe('AI provider is not configured')
    // The provider's own message — which names the environment variable — is
    // never handed to the client.
    expect(JSON.stringify(body)).not.toContain('OPENROUTER_API_KEY')
  })

  it('answers 502 when the provider fails', async () => {
    mockIsAIConfigured.mockReturnValue(true)
    mockComplete.mockRejectedValue(new Error('OpenRouter [429]: slow down'))

    const response = await POST(makeRequest({ type: 'clinical_notes', briefNotes: 'x' }))

    expect(response.status).toBe(502)
    const body = await response.json()
    expect(body.error).toContain('OpenRouter [429]: slow down')
  })

  it('never answers 500', async () => {
    mockIsAIConfigured.mockReturnValue(false)
    mockComplete.mockRejectedValue(new Error('boom'))

    const response = await POST(makeRequest({ type: 'clinical_notes', briefNotes: 'x' }))

    expect(response.status).not.toBe(500)
  })

  it('still rejects an unknown clinical type', async () => {
    const response = await POST(makeRequest({ type: 'nope' }))
    expect(response.status).toBe(400)
  })

  it('reports whether the provider is configured through lib/ai/provider', async () => {
    const { isAIConfigured } = await import('@/lib/ai/provider')
    expect(typeof isAIConfigured).toBe('function')
  })

  // The candidate lookup of the duplicate check is a database query, so the
  // feature still works in a default installation without a provider: only the
  // scoring loses the model's judgement. Without this the whole endpoint
  // answered 503 and the browser logged the failure on every patient form.
  describe('duplicate check without a provider', () => {
    beforeEach(() => {
      mockIsAIConfigured.mockReturnValue(false)
    })

    it('scores the candidates itself and never calls the model', async () => {
      prisma.patient.findMany.mockResolvedValue([
        {
          id: 'patient-1',
          patientId: 'P001',
          firstName: 'Carla',
          lastName: 'Souza',
          phone: '987650001',
          email: 'carla@example.invalid',
          dateOfBirth: new Date('1990-04-17T00:00:00Z'),
        },
      ])

      const response = await POST(
        makeRequest({
          type: 'duplicate_check',
          firstName: 'Carla',
          lastName: 'Souza',
          phone: '987650001',
        })
      )

      expect(response.status).toBe(200)
      expect(mockComplete).not.toHaveBeenCalled()

      const body = await response.json()
      expect(body.success).toBe(true)
      expect(body.data.duplicates).toHaveLength(1)
      expect(body.data.duplicates[0].id).toBe('patient-1')
      expect(body.data.duplicates[0].confidence).toBe(1)
      expect(body.data.duplicates[0].matchFields).toContain('phone')
    })

    it('leaves out the candidates that match on nothing', async () => {
      prisma.patient.findMany.mockResolvedValue([
        {
          id: 'patient-2',
          patientId: 'P002',
          firstName: 'João',
          lastName: 'Silva',
          phone: '900000000',
          email: null,
          dateOfBirth: null,
        },
      ])

      const response = await POST(
        makeRequest({
          type: 'duplicate_check',
          firstName: 'Carla',
          lastName: 'Souza',
          phone: '987650001',
        })
      )

      expect(response.status).toBe(200)
      const body = await response.json()
      expect(body.data.duplicates).toHaveLength(0)
    })
  })
})
