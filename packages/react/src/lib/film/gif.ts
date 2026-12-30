import type { Rect, Size } from '../../model/minimap'
import { compressIndexes } from './lzw'
import { buildPalette, type Palette } from './palette'

const RGB = 0xffffff
const REPAINTED_SHARE = 0.06
const KEEP_FRAME = 1 << 2
const HAS_TRANSPARENT = 1
const LOCAL_COLORS = 0x80
const TRAILER = 0x3b
const MAX_DELAY = 0xffff

const littleEndian = (value: number) => [value & 0xff, (value >> 8) & 0xff]
const ascii = (text: string) => [...text].map((character) => character.charCodeAt(0))

function changedRect(before: Uint32Array, after: Uint32Array, { width, height }: Size): { rect: Rect; count: number } | null {
  let left = width
  let right = -1
  let top = -1
  let bottom = -1
  let count = 0
  for (let y = 0, at = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, at += 1) {
      if (before[at] === after[at]) continue
      count += 1
      if (top < 0) top = y
      bottom = y
      if (x < left) left = x
      if (x > right) right = x
    }
  }
  return count === 0 ? null : { rect: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }, count }
}

interface Compact {
  indexes: Uint8Array
  colors: number[]
  bits: number
  transparent: number
}

const UNCHANGED = 0xffff

function keepUsedColors(picked: Uint16Array, palette: Palette): Compact {
  const newIndexes = new Int16Array(palette.colors.length).fill(-1)
  const colors: number[] = []
  let hasUnchanged = false
  for (const index of picked) {
    if (index === UNCHANGED) hasUnchanged = true
    else if (newIndexes[index]! < 0) {
      newIndexes[index] = colors.length
      colors.push(palette.colors[index]!)
    }
  }
  const transparent = hasUnchanged ? colors.length : -1
  const bits = Math.max(2, Math.ceil(Math.log2(Math.max(2, colors.length + (hasUnchanged ? 1 : 0)))))
  const indexes = new Uint8Array(picked.length)
  for (let at = 0; at < picked.length; at += 1) {
    const index = picked[at]!
    indexes[at] = index === UNCHANGED ? transparent : newIndexes[index]!
  }
  return { indexes, colors, bits, transparent }
}

interface PendingFrame {
  parts: Uint8Array[]
  delay: number
  transparent: number
}

interface PickedColors {
  palette: Palette
  indexes: Uint16Array
  rect: Rect
}

function encodePicture({ palette, indexes: picked, rect }: PickedColors): Omit<PendingFrame, 'delay'> {
  const { indexes, colors, bits, transparent } = keepUsedColors(picked, palette)
  const table = new Uint8Array(3 << bits)
  colors.forEach((color, index) => {
    table[index * 3] = color & 0xff
    table[index * 3 + 1] = (color >> 8) & 0xff
    table[index * 3 + 2] = (color >> 16) & 0xff
  })
  const place = [rect.x, rect.y, rect.width, rect.height].flatMap(littleEndian)
  return {
    transparent,
    parts: [Uint8Array.from([0x2c, ...place, LOCAL_COLORS | (bits - 1)]), table, Uint8Array.from([bits]), ...compressIndexes(indexes, bits), Uint8Array.from([0])],
  }
}

export class GifWriter {
  readonly #size: { width: number; height: number }
  readonly #parts: Uint8Array[] = []
  readonly #shown: Uint32Array
  #source: Uint32Array | null = null
  #pending: PendingFrame | null = null

  constructor(size: Size) {
    this.#size = { width: size.width, height: size.height }
    this.#shown = new Uint32Array(size.width * size.height)
    this.#parts.push(
      Uint8Array.from([...ascii('GIF89a'), ...littleEndian(size.width), ...littleEndian(size.height), 0x70, 0, 0]),
      Uint8Array.from([0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0]),
    )
  }

  get byteLength(): number {
    return [...this.#parts, ...(this.#pending?.parts ?? [])].reduce((sum, { byteLength }) => sum + byteLength, 0)
  }

  addFrame(pixels: Uint32Array, delay: number): void {
    const before = this.#source
    const change = before && changedRect(before, pixels, this.#size)
    if (before && !change && this.#pending && this.#pending.delay + delay <= MAX_DELAY) {
      this.#pending.delay += delay
      return
    }
    this.#flush()
    const isRepainted = !change || change.count > pixels.length * REPAINTED_SHARE
    const picked = isRepainted ? this.#repaint(pixels) : this.#touchUp(pixels, before!, change.rect, change.count)
    this.#pending = { ...encodePicture(picked), delay }
    this.#source ??= new Uint32Array(pixels.length)
    this.#source.set(pixels)
  }

  finish(): Blob {
    this.#flush()
    this.#parts.push(Uint8Array.from([TRAILER]))
    return new Blob(this.#parts as BlobPart[], { type: 'image/gif' })
  }

  #repaint(pixels: Uint32Array): PickedColors {
    const isFirst = this.#source === null
    const palette = buildPalette(pixels, this.#size.width)
    const indexes = new Uint16Array(pixels.length)
    for (let at = 0; at < pixels.length; at += 1) {
      const index = palette.indexOf(pixels[at]! & RGB)
      const color = palette.colors[index]!
      indexes[at] = !isFirst && this.#shown[at] === color ? UNCHANGED : index
      this.#shown[at] = color
    }
    return { palette, indexes, rect: { x: 0, y: 0, ...this.#size } }
  }

  #touchUp(pixels: Uint32Array, before: Uint32Array, rect: Rect, count: number): PickedColors {
    const places = this.#placesIn(rect)
    const changed = new Uint32Array(count)
    let found = 0
    for (const at of places) {
      if (before[at] === pixels[at]) continue
      changed[found] = pixels[at]!
      found += 1
    }
    const palette = buildPalette(changed, count)
    const indexes = places.map((at) => {
      if (before[at] === pixels[at]) return UNCHANGED
      const index = palette.indexOf(pixels[at]! & RGB)
      this.#shown[at] = palette.colors[index]!
      return index
    })
    return { palette, indexes: Uint16Array.from(indexes), rect }
  }

  #placesIn({ x, y, width, height }: Rect): Uint32Array {
    const places = new Uint32Array(width * height)
    for (let row = 0, to = 0; row < height; row += 1) {
      for (let column = 0; column < width; column += 1, to += 1) places[to] = (y + row) * this.#size.width + x + column
    }
    return places
  }

  #flush(): void {
    if (!this.#pending) return
    const { parts, delay, transparent } = this.#pending
    const hasTransparent = transparent >= 0
    this.#parts.push(
      Uint8Array.from([0x21, 0xf9, 4, KEEP_FRAME | (hasTransparent ? HAS_TRANSPARENT : 0), ...littleEndian(delay), hasTransparent ? transparent : 0, 0]),
      ...parts,
    )
    this.#pending = null
  }
}
