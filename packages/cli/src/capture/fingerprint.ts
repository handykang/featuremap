import { createHash } from 'node:crypto'
import { isLossy } from './image-format.js'

const BYTES_PER_PIXEL = 4

export interface DecodedImage {
  width: number
  pixels: string
}

export function fingerprintOf({ width, pixels }: DecodedImage): string {
  const bytes = Buffer.from(pixels, 'base64')
  const height = bytes.length / BYTES_PER_PIXEL / width
  return `sha256:${createHash('sha256').update(`${width}x${height}\n`).update(bytes).digest('hex')}`
}

export function isCompressedCopy(
  previous: { bytes: Buffer; decoded: DecodedImage | null; fingerprint: string | undefined },
  taken: { decoded: DecodedImage; fingerprint: string },
): boolean {
  const hasSameSize =
    previous.decoded?.width === taken.decoded.width && previous.decoded.pixels.length === taken.decoded.pixels.length
  return hasSameSize && isLossy(previous.bytes) && previous.fingerprint === taken.fingerprint
}
