import { describe, expect, it } from 'vitest'
import { fingerprintOf } from '../src/capture/fingerprint.js'
import { isLossy } from '../src/capture/image-format.js'

function chunk(name: string, body: string): Buffer {
  const size = Buffer.alloc(4)
  size.writeUInt32LE(body.length)
  return Buffer.concat([Buffer.from(name), size, Buffer.from(body), Buffer.alloc(body.length % 2)])
}

const webp = (...chunks: Buffer[]) => Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP'), ...chunks])
const avif = (brand: string) => Buffer.concat([Buffer.from([0, 0, 0, 28]), Buffer.from(`ftyp${brand}`)])

describe('isLossy', () => {
  it.each([
    ['a JPEG', Buffer.from([0xff, 0xd8, 0xff, 0xe0]), true],
    ['an AVIF', avif('avif'), true],
    ['a video that starts like an AVIF', avif('isom'), false],
    ['a lossy WebP', webp(chunk('VP8 ', 'data')), true],
    ['a lossy WebP after odd-sized metadata', webp(chunk('VP8X', '0123456789'), chunk('ICCP', 'odd'), chunk('VP8 ', 'data')), true],
    ['a lossless WebP', webp(chunk('VP8L', 'VP8 ')), false],
    ['a PNG', Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), false],
    ['an empty file', Buffer.alloc(0), false],
  ])('knows %s', (_name, image, expected) => {
    expect(isLossy(image)).toBe(expected)
  })
})

describe('fingerprintOf', () => {
  const pixels = Buffer.from([1, 2, 3, 255, 4, 5, 6, 255]).toString('base64')

  it('is the SHA-256 of the size and the pixels, so it stays the same between releases', () => {
    expect(fingerprintOf({ width: 2, pixels })).toBe('sha256:64eda64bb9c844ba4234977f7f27828e3e1d6e581a9e62afe07fcb9f9fa7f97f')
  })

  it('tells apart the same pixels in another shape', () => {
    expect(fingerprintOf({ width: 1, pixels })).not.toBe(fingerprintOf({ width: 2, pixels }))
  })
})
