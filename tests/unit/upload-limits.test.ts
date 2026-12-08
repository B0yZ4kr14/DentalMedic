import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { formatUploadLimit, uploadLimitBytes } from '@/lib/upload-limits'

const MB = 1024 * 1024

describe('uploadLimitBytes', () => {
  const original = process.env.MAX_FILE_SIZE

  beforeEach(() => {
    delete process.env.MAX_FILE_SIZE
  })
  afterEach(() => {
    if (original === undefined) delete process.env.MAX_FILE_SIZE
    else process.env.MAX_FILE_SIZE = original
  })

  it('leaves the endpoint limit alone when unset', () => {
    expect(uploadLimitBytes(20 * MB)).toBe(20 * MB)
    expect(uploadLimitBytes(2 * MB)).toBe(2 * MB)
  })

  it('lowers the endpoint limit when the ceiling is smaller', () => {
    process.env.MAX_FILE_SIZE = String(5 * MB)
    expect(uploadLimitBytes(20 * MB)).toBe(5 * MB)
  })

  it('never raises the endpoint limit', () => {
    process.env.MAX_FILE_SIZE = String(100 * MB)
    expect(uploadLimitBytes(20 * MB)).toBe(20 * MB)
    expect(uploadLimitBytes(2 * MB)).toBe(2 * MB)
  })

  it('ignores a value that is not a usable size', () => {
    for (const value of ['0', '-1', 'abc', '']) {
      process.env.MAX_FILE_SIZE = value
      expect(uploadLimitBytes(20 * MB)).toBe(20 * MB)
    }
  })
})

describe('formatUploadLimit', () => {
  it('writes megabytes above a megabyte', () => {
    expect(formatUploadLimit(20 * MB)).toBe('20 MB')
    expect(formatUploadLimit(2 * MB)).toBe('2 MB')
  })

  it('writes kilobytes below a megabyte', () => {
    expect(formatUploadLimit(512 * 1024)).toBe('512 KB')
  })
})
