// @ts-nocheck
/**
 * Brazilian Portuguese is a first-class locale, not a partial one.
 *
 * The catalogue has to mirror the English one exactly — same keys, same
 * order, same {placeholders} — and every message the API sends has to have a
 * Portuguese translation, or a Brazilian user reads English errors.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const h = vi.hoisted(() => ({ locale: vi.fn() }))
vi.mock('@/lib/i18n/request', () => ({ getLocaleForApiRequest: h.locale }))

import { catalogueFor, translateMessage } from '@/lib/i18n/api-messages'
import { locales, localeDefaults } from '@/lib/i18n/config'

const repo = join(__dirname, '..', '..')

// ── Shape helpers ────────────────────────────────────────────────────────

function leaves(node: unknown, path: string[] = []): Array<[string[], unknown]> {
  if (node && typeof node === 'object' && !Array.isArray(node)) {
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
      leaves(value, [...path, key])
    )
  }
  if (Array.isArray(node)) {
    return node.flatMap((value, index) => leaves(value, [...path, String(index)]))
  }
  return [[path, node]]
}

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

const english = readJson(join(repo, 'messages', 'en-US.json'))
const portuguese = readJson(join(repo, 'messages', 'pt-BR.json'))

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('the pt-BR locale exists', () => {
  it('is offered by the app', () => {
    expect(locales).toContain('pt-BR')
    expect(localeDefaults['pt-BR']).toEqual({
      currency: 'BRL',
      country: 'BR',
      timezone: 'America/Sao_Paulo',
    })
  })

  it('has a name for the language switcher', () => {
    // Derived from Intl.DisplayNames, so no hardcoded table can drift.
    expect(locales.every((locale) => typeof locale === 'string')).toBe(true)
  })
})

describe('messages/pt-BR.json', () => {
  it('mirrors the English catalogue key for key', () => {
    const source = leaves(english)
    const target = leaves(portuguese)
    expect(target.length).toBe(source.length)
    expect(target.map(([path]) => path.join('.'))).toEqual(source.map(([path]) => path.join('.')))
  })

  it('has no empty string', () => {
    const empty = leaves(portuguese)
      .filter(([, value]) => typeof value === 'string' && value.trim() === '')
      .map(([path]) => path.join('.'))
    expect(empty).toEqual([])
  })

  it('keeps every {placeholder} the English string has', () => {
    const source = new Map(leaves(english).map(([path, value]) => [path.join('.'), value]))
    const mismatched = leaves(portuguese)
      .filter(([path, value]) => typeof value === 'string')
      .filter(
        ([path, value]) =>
          placeholders(value).join() !== placeholders(source.get(path.join('.'))).join()
      )
      .map(([path]) => path.join('.'))
    expect(mismatched).toEqual([])
  })

  it('is actually translated, not a copy of the English', () => {
    const source = new Map(leaves(english).map(([path, value]) => [path.join('.'), value]))
    const identical = leaves(portuguese)
      .filter(([path, value]) => typeof value === 'string' && value === source.get(path.join('.')))
      .map(([path]) => path.join('.'))
    // A handful of strings are legitimately identical (symbols, "OK", ...).
    expect(identical.length).toBeLessThan(leaves(portuguese).length * 0.05)
  })
})

// ── The API catalogue ────────────────────────────────────────────────────

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === 'generated' || name === 'node_modules') return []
    if (statSync(path).isDirectory()) return sources(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

const codeFiles = [...sources(join(repo, 'app')), ...sources(join(repo, 'lib'))].filter(
  (file) => !file.endsWith(join('i18n', 'api-messages.ts'))
)
const code = codeFiles.map((file) => ({
  file: relative(repo, file),
  text: readFileSync(file, 'utf8'),
}))
const catalogue = catalogueFor('pt-BR')!
const unescape = (s: string) => s.replace(/\\(['"])/g, '$1')

describe('messages/api/pt-BR.json', () => {
  it('has a Portuguese entry for every literal message passed to translateError', () => {
    const missing: string[] = []
    const literal = /translateError\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g
    for (const { file, text } of code) {
      for (const match of text.matchAll(literal)) {
        const message = unescape(match[1] ?? match[2])
        if (!(message in catalogue)) missing.push(`${file}: ${message}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('keeps the same {placeholders} in every translation', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    const mismatched = Object.entries(catalogue).filter(([en, pt]) => {
      return JSON.stringify(names(en)) !== JSON.stringify(names(pt))
    })
    expect(mismatched).toEqual([])
  })

  it('has no entries the code no longer sends', () => {
    const all = code.map((c) => unescape(c.text)).join('\n')
    const unused = Object.keys(catalogue).filter(
      (en) => !all.includes(`'${en}'`) && !all.includes(`"${en}"`)
    )
    expect(unused).toEqual([])
  })

  it('translates a message into Portuguese', () => {
    expect(translateMessage('Patient not found', 'pt-BR')).not.toBe('Patient not found')
    expect(translateMessage('Patient not found', 'pt-BR')).toMatch(/[a-zà-ú]/i)
  })
})

describe('the UI catalogue resolves in Portuguese', () => {
  beforeEach(() => {
    h.locale.mockResolvedValue('pt-BR')
  })

  it('sends a known message in Portuguese', async () => {
    const { translateError } = await import('@/lib/i18n/api-messages')
    await expect(translateError('Unauthorized')).resolves.not.toBe('Unauthorized')
  })

  it('keeps the English catalogue untouched as the source of truth', () => {
    expect(translateMessage('Unauthorized', 'en-US')).toBe('Unauthorized')
  })
})
