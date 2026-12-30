export interface Palette {
  colors: Uint32Array
  indexOf: (color: number) => number
}

const MAX_COLORS = 255
const MAX_KEPT_COLORS = 96
const KEPT_SHARE = 0.002
const MANY_PIXELS = 60_000
const RGB = 0xffffff
const FINE_BITS = 0xfcfcfc

const redOf = (color: number) => color & 0xff
const greenOf = (color: number) => (color >> 8) & 0xff
const blueOf = (color: number) => (color >> 16) & 0xff
const fineBin = (color: number) => ((redOf(color) >> 2) << 12) | ((greenOf(color) >> 2) << 6) | (blueOf(color) >> 2)

interface Entry {
  color: number
  weight: number
}

interface Group {
  entries: Entry[]
  error: number
  mean: readonly [number, number, number]
  axis: number
}

const CHANNELS = [redOf, greenOf, blueOf] as const

function describe(entries: Entry[]): Group {
  let total = 0
  const sums = [0, 0, 0]
  const squares = [0, 0, 0]
  for (const { color, weight } of entries) {
    total += weight
    CHANNELS.forEach((channel, axis) => {
      const value = channel(color)
      sums[axis]! += value * weight
      squares[axis]! += value * value * weight
    })
  }
  const errors = squares.map((square, axis) => square - (sums[axis]! * sums[axis]!) / total)
  const axis = errors.indexOf(Math.max(...errors))
  return {
    entries,
    error: entries.length > 1 ? errors.reduce((sum, error) => sum + error, 0) : 0,
    mean: [sums[0]! / total, sums[1]! / total, sums[2]! / total],
    axis,
  }
}

function groupColors(entries: Entry[], count: number): number[] {
  if (entries.length === 0) return []
  const groups = [describe(entries)]
  while (groups.length < count) {
    const worst = groups.reduce((most, group, index) => (group.error > groups[most]!.error ? index : most), 0)
    const { entries: inside, error, mean, axis } = groups[worst]!
    if (error <= 0) break
    const channel = CHANNELS[axis]!
    const low = inside.filter(({ color }) => channel(color) <= mean[axis]!)
    const high = inside.filter(({ color }) => channel(color) > mean[axis]!)
    if (low.length === 0 || high.length === 0) {
      groups[worst] = { ...groups[worst]!, error: 0 }
      continue
    }
    groups[worst] = describe(low)
    groups.push(describe(high))
  }
  return groups.map(({ mean: [r, g, b] }) => Math.round(r) | (Math.round(g) << 8) | (Math.round(b) << 16))
}

function countColors(pixels: Uint32Array, width: number, step: number): { counts: Map<number, number>; total: number } {
  const counts = new Map<number, number>()
  const height = pixels.length / width
  let total = 0
  for (let y = 0; y < height; y += 1) {
    let run = 0
    const start = step === 2 ? y & 1 : 0
    let previous = pixels[y * width + Math.min(start, width - 1)]! & RGB
    for (let x = start; x < width; x += step) {
      const color = pixels[y * width + x]! & RGB
      total += 1
      if (color === previous) {
        run += 1
        continue
      }
      if (run > 0) counts.set(previous, (counts.get(previous) ?? 0) + run)
      previous = color
      run = 1
    }
    if (run > 0) counts.set(previous, (counts.get(previous) ?? 0) + run)
  }
  return { counts, total }
}

function chooseColors(pixels: Uint32Array, width: number): number[] {
  const sampled = pixels.length > MANY_PIXELS ? countColors(pixels, width, 2) : null
  const { counts, total } = sampled && sampled.counts.size > MAX_COLORS ? sampled : countColors(pixels, width, 1)
  if (counts.size <= MAX_COLORS) return [...counts.keys()]
  const kept = [...counts]
    .filter(([, count]) => count > total * KEPT_SHARE)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_KEPT_COLORS)
    .map(([color]) => color)
  const isKept = new Set(kept)
  const bins = new Map<number, number>()
  for (const [color, count] of counts) {
    if (!isKept.has(color)) bins.set(color & FINE_BITS, (bins.get(color & FINE_BITS) ?? 0) + count)
  }
  const rest = [...bins].map(([color, count]) => ({ color: color | 0x020202, weight: Math.sqrt(count) }))
  return [...new Set([...kept, ...groupColors(rest, MAX_COLORS - kept.length)])]
}

export function buildPalette(pixels: Uint32Array, width: number): Palette {
  const colors = Uint32Array.from(chooseColors(pixels, width))
  const exact = new Map([...colors].map((color, index) => [color, index]))
  const nearest = new Int16Array(1 << 18).fill(-1)
  let lastColor = -1
  let lastIndex = 0

  const findNearest = (color: number) => {
    const r = redOf(color)
    const g = greenOf(color)
    const b = blueOf(color)
    let best = 0
    let bestDistance = Infinity
    for (let index = 0; index < colors.length; index += 1) {
      const candidate = colors[index]!
      const dr = redOf(candidate) - r
      const dg = greenOf(candidate) - g
      const db = blueOf(candidate) - b
      const distance = dr * dr * 3 + dg * dg * 5 + db * db * 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = index
      }
    }
    return best
  }

  return {
    colors,
    indexOf: (color) => {
      if (color === lastColor) return lastIndex
      lastColor = color
      const bin = fineBin(color)
      let index = exact.get(color)
      if (index === undefined) {
        index = nearest[bin]!
        if (index < 0) {
          index = findNearest(color)
          nearest[bin] = index
        }
      }
      lastIndex = index
      return index
    },
  }
}
