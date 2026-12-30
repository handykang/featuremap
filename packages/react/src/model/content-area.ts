import type { Rect, Size } from './minimap'

export interface Pixels extends Size {
  data: Uint8ClampedArray
}

const BLOCK = 8
const SOLID_BLOCK = 4
const NEAR_COLOR = 10
const PANEL_COLOR = 6
const DIMMED_SHARE = 0.8
const FAINT_SHARE = 0.35
const MIN_BACKGROUND_SHARE = 0.3
const MIN_PANEL_SHARE = 0.03
const MAX_PANEL_SHARE = 0.7
const MIN_STRAIGHT_EDGE = 0.8
const MAX_BRIGHT_OUTSIDE = 0.02
const CORNER = 0.16
const MAX_BADGE_SHARE = 0.02
const RING = 6
const MAX_SEAM = 4
const PADDING = 0.03
const WORTH_ENLARGING = 0.8

interface Color {
  r: number
  g: number
  b: number
}

interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

const widthOf = ({ left, right }: Bounds) => right - left
const heightOf = ({ top, bottom }: Bounds) => bottom - top
const areaOf = (bounds: Bounds) => widthOf(bounds) * heightOf(bounds)

function join(a: Bounds, b: Bounds): Bounds {
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  }
}

function distance(data: Uint8ClampedArray, at: number, { r, g, b }: Color): number {
  return Math.max(Math.abs(data[at]! - r), Math.abs(data[at + 1]! - g), Math.abs(data[at + 2]! - b))
}

function brightness(data: Uint8ClampedArray, at: number): number {
  return Math.max(data[at]!, data[at + 1]!, data[at + 2]!)
}

function mostCommonColor({ data, width }: Pixels, { left, top, right, bottom }: Bounds, isCounted: (at: number) => boolean = () => true): Color | null {
  const counts = new Uint32Array(4096)
  const sums = new Float64Array(4096 * 3)
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const at = (y * width + x) * 4
      if (!isCounted(at)) continue
      const bin = ((data[at]! >> 4) << 8) | ((data[at + 1]! >> 4) << 4) | (data[at + 2]! >> 4)
      counts[bin]! += 1
      sums[bin * 3]! += data[at]!
      sums[bin * 3 + 1]! += data[at + 1]!
      sums[bin * 3 + 2]! += data[at + 2]!
    }
  }
  let best = 0
  for (let bin = 1; bin < counts.length; bin += 1) if (counts[bin]! > counts[best]!) best = bin
  const count = counts[best]!
  if (count === 0) return null
  return { r: sums[best * 3]! / count, g: sums[best * 3 + 1]! / count, b: sums[best * 3 + 2]! / count }
}

function highest(values: Uint32Array, share: number): number {
  const total = values.reduce((sum, count) => sum + count, 0)
  let seen = 0
  for (let value = values.length - 1; value > 0; value -= 1) {
    seen += values[value]!
    if (seen > total * share) return value
  }
  return 0
}

interface Island extends Bounds {
  blocks: number
}

function findIslands({ width, height }: Size, isContent: (at: number) => boolean): Island[] {
  const columns = Math.ceil(width / BLOCK)
  const rows = Math.ceil(height / BLOCK)
  const bounds = new Array<Bounds | undefined>(columns * rows)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isContent((y * width + x) * 4)) continue
      const block = Math.floor(y / BLOCK) * columns + Math.floor(x / BLOCK)
      const pixel = { left: x, top: y, right: x + 1, bottom: y + 1 }
      const known = bounds[block]
      if (!known) bounds[block] = pixel
      else {
        known.left = Math.min(known.left, x)
        known.right = Math.max(known.right, x + 1)
        known.bottom = y + 1
      }
    }
  }

  const islands: Island[] = []
  bounds.forEach((start, block) => {
    if (!start) return
    let island: Island = { ...start, blocks: 0 }
    const queue = [block]
    bounds[block] = undefined
    for (const current of queue) {
      island.blocks += 1
      const column = current % columns
      const row = Math.floor(current / columns)
      for (let y = Math.max(0, row - 2); y <= Math.min(rows - 1, row + 2); y += 1) {
        for (let x = Math.max(0, column - 2); x <= Math.min(columns - 1, column + 2); x += 1) {
          const next = y * columns + x
          const found = bounds[next]
          if (!found) continue
          bounds[next] = undefined
          island = { ...join(island, found), blocks: island.blocks }
          queue.push(next)
        }
      }
    }
    islands.push(island)
  })
  return islands
}

function findSolidBlocks({ width, height }: Size, isColored: (at: number) => boolean): (at: number) => boolean {
  const columns = Math.ceil(width / SOLID_BLOCK)
  const counts = new Uint8Array(columns * Math.ceil(height / SOLID_BLOCK))
  const blockOf = (at: number) => {
    const { x, y } = pointOf(at, width)
    return Math.floor(y / SOLID_BLOCK) * columns + Math.floor(x / SOLID_BLOCK)
  }
  for (let at = 0; at < width * height * 4; at += 4) if (isColored(at)) counts[blockOf(at)]! += 1
  return (at) => counts[blockOf(at)] === SOLID_BLOCK * SOLID_BLOCK
}

function withoutCornerBadges(islands: readonly Island[], { width, height }: Size): Island[] {
  const total = islands.reduce((sum, { blocks }) => sum + blocks, 0)
  return islands.filter((island) => {
    const x = (island.left + island.right) / 2 / width
    const y = (island.top + island.bottom) / 2 / height
    const isInCorner = Math.min(x, 1 - x) < CORNER && Math.min(y, 1 - y) < CORNER
    const isSmall = areaOf(island) < width * height * MAX_BADGE_SHARE && island.blocks < total * 0.4
    return !(isInCorner && isSmall)
  })
}

function growPanel({ data, width, height }: Pixels, seed: Bounds, color: Color): Bounds {
  const isPanel = (x: number, y: number) => distance(data, (y * width + x) * 4, color) <= PANEL_COLOR
  const hasPanelInColumn = (x: number, { top, bottom }: Bounds) => {
    let count = 0
    for (let y = top; y < bottom; y += 1) if (isPanel(x, y)) count += 1
    return count > (bottom - top) * MIN_STRAIGHT_EDGE
  }
  const hasPanelInRow = (y: number, { left, right }: Bounds) => {
    let count = 0
    for (let x = left; x < right; x += 1) if (isPanel(x, y)) count += 1
    return count > (right - left) * MIN_STRAIGHT_EDGE
  }
  const panel = { ...seed }
  const stepsTo = (side: keyof Bounds): number => {
    const isAcross = side === 'left' || side === 'right'
    const isForward = side === 'right' || side === 'bottom'
    const room = isForward ? (isAcross ? width : height) - panel[side] : panel[side]
    for (let step = 1; step <= Math.min(room, MAX_SEAM); step += 1) {
      const line = isForward ? panel[side] + step - 1 : panel[side] - step
      if (isAcross ? hasPanelInColumn(line, panel) : hasPanelInRow(line, panel)) return isForward ? step : -step
    }
    return 0
  }
  let isGrowing = true
  while (isGrowing) {
    isGrowing = false
    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      const steps = stepsTo(side)
      if (steps === 0) continue
      panel[side] += steps
      isGrowing = true
    }
  }
  return panel
}

function hasStraightEdges({ data, width }: Pixels, panel: Bounds, color: Color): boolean {
  const inset = Math.max(1, Math.round(Math.min(widthOf(panel), heightOf(panel)) * 0.08))
  const isPanel = (x: number, y: number) => distance(data, (y * width + x) * 4, color) <= PANEL_COLOR
  const share = (length: number, isPanelAt: (step: number) => boolean) => {
    let count = 0
    for (let step = inset; step < length - inset; step += 1) if (isPanelAt(step)) count += 1
    return count / Math.max(1, length - inset * 2)
  }
  return [
    share(widthOf(panel), (step) => isPanel(panel.left + step, panel.top + 1)),
    share(widthOf(panel), (step) => isPanel(panel.left + step, panel.bottom - 2)),
    share(heightOf(panel), (step) => isPanel(panel.left + 1, panel.top + step)),
    share(heightOf(panel), (step) => isPanel(panel.right - 2, panel.top + step)),
  ].every((edge) => edge >= MIN_STRAIGHT_EDGE)
}

function findDialog(pixels: Pixels): Bounds | null {
  const { data, width, height } = pixels
  const levels = new Uint32Array(256)
  for (let at = 0; at < data.length; at += 4) levels[brightness(data, at)]! += 1
  const bright = highest(levels, 0.002) * DIMMED_SHARE
  const isBright = (at: number) => brightness(data, at) >= bright

  const islands = withoutCornerBadges(findIslands(pixels, isBright), pixels)
  const [first, ...rest] = islands
  if (!first) return null
  const lit = rest.reduce<Bounds>(join, first)
  const around = {
    left: Math.max(0, lit.left - RING),
    top: Math.max(0, lit.top - RING),
    right: Math.min(width, lit.right + RING),
    bottom: Math.min(height, lit.bottom + RING),
  }
  const isAroundLit = (at: number) => !isWithin(lit, pointOf(at, width))
  const colors = [mostCommonColor(pixels, lit), mostCommonColor(pixels, around, isAroundLit)]
  for (const color of colors) {
    const panel = color && growPanel(pixels, lit, color)
    if (panel && isLoneDialog(pixels, panel, color, isBright)) return panel
  }
  return null
}

const pointOf = (at: number, width: number) => ({ x: (at / 4) % width, y: Math.floor(at / 4 / width) })
const isWithin = ({ left, top, right, bottom }: Bounds, { x, y }: { x: number; y: number }) => x >= left && x < right && y >= top && y < bottom

function isLoneDialog(pixels: Pixels, panel: Bounds, color: Color, isBright: (at: number) => boolean): boolean {
  const { data, width, height } = pixels
  const share = areaOf(panel) / (width * height)
  if (share < MIN_PANEL_SHARE || share > MAX_PANEL_SHARE || !hasStraightEdges(pixels, panel, color)) return false

  const isOutside = (at: number) => !isWithin(panel, pointOf(at, width))
  let brightOutside = 0
  for (let at = 0; at < data.length; at += 4) if (isBright(at) && isOutside(at)) brightOutside += 1
  if (brightOutside > width * height * MAX_BRIGHT_OUTSIDE) return false
  const behind = mostCommonColor(pixels, { left: 0, top: 0, right: width, bottom: height }, isOutside)
  return !behind || Math.max(Math.abs(behind.r - color.r), Math.abs(behind.g - color.g), Math.abs(behind.b - color.b)) > PANEL_COLOR
}

function findPageContent(pixels: Pixels): Bounds | null {
  const { data, width, height } = pixels
  const background = mostCommonColor(pixels, { left: 0, top: 0, right: width, bottom: height })
  if (!background) return null
  const contrasts = new Uint32Array(256)
  let backgroundCount = 0
  for (let at = 0; at < data.length; at += 4) {
    const contrast = Math.round(distance(data, at, background))
    contrasts[contrast]! += 1
    if (contrast <= NEAR_COLOR) backgroundCount += 1
  }
  if (backgroundCount < width * height * MIN_BACKGROUND_SHARE) return null

  const visible = Math.max(NEAR_COLOR * 2, highest(contrasts, 0.001) * FAINT_SHARE)
  const isSolid = findSolidBlocks(pixels, (at) => distance(data, at, background) > NEAR_COLOR * 2)
  const islands = withoutCornerBadges(
    findIslands(pixels, (at) => distance(data, at, background) > visible || isSolid(at)),
    pixels,
  )
  const [first, ...rest] = islands
  return first ? rest.reduce<Bounds>(join, first) : null
}

export function findContentArea(pixels: Pixels): Rect | null {
  const { width, height } = pixels
  const bounds = findDialog(pixels) ?? findPageContent(pixels)
  if (!bounds) return null
  const padding = Math.round(Math.max(width, height) * PADDING)
  const left = Math.max(0, bounds.left - padding)
  const top = Math.max(0, bounds.top - padding)
  const right = Math.min(width, bounds.right + padding)
  const bottom = Math.min(height, bounds.bottom + padding)
  const isWorthIt = Math.max((right - left) / width, (bottom - top) / height) <= WORTH_ENLARGING
  return isWorthIt
    ? { x: left / width, y: top / height, width: (right - left) / width, height: (bottom - top) / height }
    : null
}

export function joinAreas(areas: ReadonlyArray<Rect | null>): Rect | null {
  const [first, ...rest] = areas
  if (!first || rest.some((area) => !area)) return null
  return rest.reduce<Rect>((joined, area) => {
    const x = Math.min(joined.x, area!.x)
    const y = Math.min(joined.y, area!.y)
    return {
      x,
      y,
      width: Math.max(joined.x + joined.width, area!.x + area!.width) - x,
      height: Math.max(joined.y + joined.height, area!.y + area!.height) - y,
    }
  }, first)
}
