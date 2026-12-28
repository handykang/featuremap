import { describe, expect, it } from 'vitest'
import { UPLOAD_LIMITS, checkUploadLimits } from '../src/upload-limits'

const MB = 1024 * 1024
const files = (count: number, size: number) => Array.from({ length: count }, (_, index) => ({ name: `f${index}.json`, size }))

describe('checkUploadLimits', () => {
  it.each([
    ['a normal single file', files(1, 1000)],
    ['exactly the per-file maximum', files(1, UPLOAD_LIMITS.maxFileBytes)],
    ['exactly the file count maximum', files(UPLOAD_LIMITS.maxFileCount, 1000)],
    ['exactly the total maximum', files(3, 5 * MB)],
    ['no files', []],
  ])('accepts %s', (_label, input) => {
    expect(checkUploadLimits(input, 'en')).toEqual({ ok: true })
  })

  it('rejects one byte over the per-file maximum and names the file', () => {
    const result = checkUploadLimits([{ name: 'big.json', size: UPLOAD_LIMITS.maxFileBytes + 1 }], 'en')

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('big.json')
  })

  it('rejects more files than the count maximum', () => {
    const result = checkUploadLimits(files(UPLOAD_LIMITS.maxFileCount + 1, 10), 'en')

    expect(result.ok).toBe(false)
  })

  it('rejects when the total exceeds the maximum although each file fits', () => {
    const result = checkUploadLimits(files(4, 4 * MB), 'en')

    expect(result.ok).toBe(false)
  })

  it.each([
    ['too many files', files(UPLOAD_LIMITS.maxFileCount + 1, 10)],
    ['a file that is too large', files(1, UPLOAD_LIMITS.maxFileBytes + 1)],
    ['files that are too large together', files(4, 4 * MB)],
  ])('describes %s in the language of the page only', (_label, input) => {
    const messageIn = (language: 'ko' | 'en') => {
      const result = checkUploadLimits(input, language)
      return result.ok ? '' : result.message
    }

    expect(messageIn('en')).toMatch(/^[^가-힣]+$/)
    expect(messageIn('ko')).toMatch(/[가-힣]/)
    expect(messageIn('ko').replace(/f0\.json|MB/g, '')).not.toMatch(/[A-Za-z]/)
  })

  it('honours custom limits', () => {
    const limits = { maxFileBytes: 10, maxFileCount: 1, maxTotalBytes: 10 }

    expect(checkUploadLimits(files(2, 1), 'en', limits).ok).toBe(false)
  })
})
