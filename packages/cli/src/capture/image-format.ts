import path from 'node:path'

export const IMAGE_FORMATS = ['webp', 'webp-lossless', 'png'] as const
export type ImageFormat = (typeof IMAGE_FORMATS)[number]

export const WRITABLE_EXTENSIONS = ['.png', '.webp']

function extensionOf(file: string): string {
  return path.extname(file).toLowerCase()
}

export function isWritable(file: string): boolean {
  return WRITABLE_EXTENSIONS.includes(extensionOf(file))
}

export function newExtensionFor(format: ImageFormat): string {
  return format === 'png' ? '.png' : '.webp'
}

export function formatForFile(file: string, preferred: ImageFormat): ImageFormat {
  if (extensionOf(file) === '.png') return 'png'
  return preferred === 'webp-lossless' ? 'webp-lossless' : 'webp'
}

const LOSSLESS = 1
const SHARP_TEXT = 0.9

export interface ImageEncoding {
  type: 'image/png' | 'image/webp'
  qualities: number[]
}

export const ENCODINGS: Record<ImageFormat, ImageEncoding> = {
  webp: { type: 'image/webp', qualities: [LOSSLESS, SHARP_TEXT] },
  'webp-lossless': { type: 'image/webp', qualities: [LOSSLESS] },
  png: { type: 'image/png', qualities: [LOSSLESS] },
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

const PNG_START = Buffer.from('89504e470d0a1a0a', 'hex')

const isWebp = (image: Buffer) => image.toString('latin1', 0, 4) === 'RIFF' && image.toString('latin1', 8, 12) === 'WEBP'

export type ImageContent = 'png' | 'jpeg' | 'webp-lossless' | 'webp-lossy' | 'animated' | 'other'

export function recognizeImage(image: Buffer): ImageContent {
  if (image.subarray(0, PNG_START.length).equals(PNG_START)) {
    const beforePixels = image.subarray(0, Math.max(image.indexOf('IDAT', 0, 'latin1'), 0))
    return beforePixels.includes('acTL', 0, 'latin1') ? 'animated' : 'png'
  }
  if (image.subarray(0, JPEG_START.length).equals(JPEG_START)) return 'jpeg'
  if (!isWebp(image)) return 'other'
  if (listWebpChunks(image).includes('ANIM')) return 'animated'
  return isLossy(image) ? 'webp-lossy' : 'webp-lossless'
}

export function isLossy(image: Buffer): boolean {
  const textAt = (start: number) => image.toString('latin1', start, start + 4)
  if (image.subarray(0, JPEG_START.length).equals(JPEG_START)) return true
  if (textAt(4) === 'ftyp') return AVIF_BRANDS.includes(textAt(8))
  return isWebp(image) && listWebpChunks(image).includes('VP8 ')
}
