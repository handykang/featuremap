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
    expect(checkUploadLimits(input)).toEqual({ ok: true })
  })

  it('rejects one byte over the per-file maximum and names the file', () => {
    const result = checkUploadLimits([{ name: 'big.json', size: UPLOAD_LIMITS.maxFileBytes + 1 }])

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('big.json')
  })

  it('rejects more files than the count maximum', () => {
    const result = checkUploadLimits(files(UPLOAD_LIMITS.maxFileCount + 1, 10))

    expect(result.ok).toBe(false)
  })

  it('rejects when the total exceeds the maximum although each file fits', () => {
    const result = checkUploadLimits(files(4, 4 * MB))

    expect(result.ok).toBe(false)
  })

  it('writes the message in Korean and English', () => {
    const result = checkUploadLimits(files(UPLOAD_LIMITS.maxFileCount + 1, 10))

    expect(result.ok ? '' : result.message).toMatch(/너무 많습니다[\s\S]*Too many files/)
  })

  it('honours custom limits', () => {
    const limits = { maxFileBytes: 10, maxFileCount: 1, maxTotalBytes: 10 }

    expect(checkUploadLimits(files(2, 1), limits).ok).toBe(false)
  })
})
