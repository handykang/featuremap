export interface GifFrame {
  delay: number
  rect: { x: number; y: number; width: number; height: number }
  pixels: Uint32Array
}

export interface GifFile {
  width: number
  height: number
  repeats: boolean
  frames: GifFrame[]
}

function decompress(bytes: number[], minBits: number, length: number): number[] {
  const clear = 1 << minBits
  const end = clear + 1
  let table: number[][] = []
  let bits = 0
  let previous: number[] | null = null
  const reset = () => {
    table = Array.from({ length: end + 1 }, (_, code) => (code < clear ? [code] : []))
    bits = minBits + 1
    previous = null
  }
  reset()
  const out: number[] = []
  let buffer = 0
  let held = 0
  for (const byte of bytes) {
    buffer |= byte << held
    held += 8
    while (held >= bits) {
      const code = buffer & ((1 << bits) - 1)
      buffer >>>= bits
      held -= bits
      if (code === clear) {
        reset()
        continue
      }
      if (code === end) {
        if (out.length !== length) throw new Error(`Got ${out.length} pixels instead of ${length}`)
        return out
      }
      const known: number[] | null = previous
      const entry: number[] | undefined = code < table.length ? table[code] : known ? [...known, known[0]!] : undefined
      if (!entry || code > table.length) throw new Error(`Unknown code ${code}`)
      for (const index of entry) out.push(index)
      if (known && table.length < 4096) {
        table.push([...known, entry[0]!])
        if (table.length === 1 << bits && bits < 12) bits += 1
      }
      previous = entry
    }
  }
  throw new Error('The picture data has no end')
}

export async function readGif(blob: Blob): Promise<GifFile> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const short = (at: number) => bytes[at]! | (bytes[at + 1]! << 8)
  if (String.fromCharCode(...bytes.slice(0, 6)) !== 'GIF89a') throw new Error('Not a GIF')
  const width = short(6)
  const height = short(8)
  const canvas = new Uint32Array(width * height)
  const frames: GifFrame[] = []
  let repeats = false
  let delay = 0
  let transparent = -1
  let at = 13
  const readBlocks = () => {
    const data: number[] = []
    while (bytes[at]! > 0) {
      data.push(...bytes.slice(at + 1, at + 1 + bytes[at]!))
      at += bytes[at]! + 1
    }
    at += 1
    return data
  }
  while (bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      const label = bytes[at + 1]
      at += 2
      const data = readBlocks()
      if (label === 0xff) repeats = true
      if (label === 0xf9) {
        delay = data[1]! | (data[2]! << 8)
        transparent = data[0]! & 1 ? data[3]! : -1
      }
      continue
    }
    if (bytes[at] !== 0x2c) throw new Error(`Unknown block ${bytes[at]} at ${at}`)
    const rect = { x: short(at + 1), y: short(at + 3), width: short(at + 5), height: short(at + 7) }
    const colorCount = 2 << (bytes[at + 9]! & 7)
    const table = at + 10
    at = table + colorCount * 3
    const minBits = bytes[at]!
    at += 1
    decompress(readBlocks(), minBits, rect.width * rect.height).forEach((index, place) => {
      if (index === transparent) return
      const color = table + index * 3
      const to = (rect.y + Math.floor(place / rect.width)) * width + rect.x + (place % rect.width)
      canvas[to] = bytes[color]! | (bytes[color + 1]! << 8) | (bytes[color + 2]! << 16)
    })
    frames.push({ delay, rect, pixels: canvas.slice() })
  }
  return { width, height, repeats, frames }
}
