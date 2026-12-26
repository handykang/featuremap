import path from 'node:path'

export type ImageFormat = 'image/png' | 'image/webp'

const FORMAT_BY_EXTENSION: Record<string, ImageFormat> = {
  '.png': 'image/png',
  '.webp': 'image/webp',
}

export function imageFormatOf(file: string): ImageFormat | undefined {
  return FORMAT_BY_EXTENSION[path.extname(file).toLowerCase()]
}
