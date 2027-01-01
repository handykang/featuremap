const MOST_LETTERS = 40
const NOT_FOR_FILE_NAMES = /[^\p{L}\p{M}\p{N}]+/gu

export function toFileName(text: string): string {
  const letters = [...text.normalize('NFC').replace(NOT_FOR_FILE_NAMES, '-')].slice(0, MOST_LETTERS)
  return letters.join('').replace(/^-|-$/g, '')
}
