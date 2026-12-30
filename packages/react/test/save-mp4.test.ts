import { afterEach, describe, expect, it, vi } from 'vitest'
import { canSaveMp4 } from '../src/lib/film/save-mp4'

const MACROBLOCKS_OF_LEVEL: Record<string, number> = { '28': 8192, '32': 22080 }

class LevelCheckingEncoder {
  static isConfigSupported({ codec, width, height }: VideoEncoderConfig) {
    const limit = MACROBLOCKS_OF_LEVEL[codec.slice(-2)] ?? 0
    return Promise.resolve({ supported: Math.ceil(width / 16) * Math.ceil(height / 16) <= limit })
  }
}

describe('canSaveMp4', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    { name: 'the usual wide film', width: 1000, height: 700 },
    { name: 'the tallest wide film', width: 1000, height: 832 },
    { name: 'the tallest phone film', width: 620, height: 1040 },
  ])('fits $name', async ({ width, height }) => {
    vi.stubGlobal('VideoEncoder', LevelCheckingEncoder)
    vi.stubGlobal('VideoFrame', class {})

    expect(await canSaveMp4({ width, height })).toBe(true)
  })

  it('says no without an encoder', async () => {
    vi.stubGlobal('VideoEncoder', undefined)

    expect(await canSaveMp4({ width: 1000, height: 700 })).toBe(false)
  })
})
