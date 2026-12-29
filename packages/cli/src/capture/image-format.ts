import path from 'node:path'

export type ImageFormat = 'image/png' | 'image/webp'

const FORMAT_BY_EXTENSION: Record<string, ImageFormat> = {
  '.png': 'image/png',
  '.webp': 'image/webp',
}

export const WRITABLE_EXTENSIONS = Object.keys(FORMAT_BY_EXTENSION)

export function imageFormatOf(file: string): ImageFormat | undefined {
  return FORMAT_BY_EXTENSION[path.extname(file).toLowerCase()]
}

const JPEG_START = Buffer.from([0xff, 0xd8, 0xff])
const AVIF_BRANDS = ['avif', 'avis']
const WEBP_FIRST_CHUNK = 12
const CHUNK_HEADER = 8

function listWebpChunks(image: Buffer): string[] {
  const names: string[] = []
  let start = WEBP_FIRST_CHUNK
  while (start + CHUNK_HEADER <= image.length) {
    names.push(image.toString('latin1', start, start + 4))
    const size = image.readUInt32LE(start + 4)
    start += CHUNK_HEADER + size + (size % 2)
  }
  return names
}

export function isLossy(image: Buffer): boolean {
  const textAt = (start: number) => image.toString('latin1', start, start + 4)
  if (image.subarray(0, JPEG_START.length).equals(JPEG_START)) return true
  if (textAt(4) === 'ftyp') return AVIF_BRANDS.includes(textAt(8))
  return textAt(0) === 'RIFF' && textAt(8) === 'WEBP' && listWebpChunks(image).includes('VP8 ')
}
