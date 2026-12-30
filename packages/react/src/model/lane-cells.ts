import type { GridPoint } from './board-plan'
import type { Rect, Size } from './minimap'
import type { Point } from './rounded-path'

export interface GridAxis {
  spans: ReadonlyArray<{ start: number; size: number }>
  size: number
  gap: number
}

export interface LaneCells {
  flowId: string
  origin: GridPoint
  cols: GridAxis
  rows: GridAxis
  isDownward: boolean
  isStaggered: boolean
}

function spanAt({ spans, size, gap }: GridAxis, index: number): { start: number; size: number } {
  const known = spans[index]
  if (known) return known
  const first = spans[0] ?? { start: 0, size }
  if (index < 0) return { start: first.start + index * (size + gap), size }
  const last = spans.at(-1) ?? first
  return { start: last.start + last.size + gap + (index - spans.length) * (size + gap), size }
}

function nearestIndex(axis: GridAxis, [low, high]: readonly [number, number], distanceTo: (span: { start: number; size: number }) => number): number {
  let nearest = low
  let shortest = Infinity
  for (let index = low; index <= high; index += 1) {
    const distance = Math.abs(distanceTo(spanAt(axis, index)))
    if (distance >= shortest) continue
    shortest = distance
    nearest = index
  }
  return nearest
}

export function rectOfCell({ origin, cols, rows, isDownward }: LaneCells, { col, row }: GridPoint, { width, height }: Size): Rect {
  const along = spanAt(cols, col - origin.col)
  const across = spanAt(rows, row - origin.row)
  return isDownward
    ? { x: across.start + (across.size - width) / 2, y: along.start, width, height }
    : { x: along.start, y: across.start + (across.size - height) / 2, width, height }
}

export interface CellRange {
  first: GridPoint
  last: GridPoint
}

export function nearestCell({ origin, cols, rows, isDownward }: LaneCells, { x, y, width, height }: Point & Size, { first, last }: CellRange): GridPoint {
  const start = isDownward ? y : x
  const middle = isDownward ? x + width / 2 : y + height / 2
  return {
    col: origin.col + nearestIndex(cols, [first.col - origin.col, last.col - origin.col], (span) => span.start - start),
    row: origin.row + nearestIndex(rows, [first.row - origin.row, last.row - origin.row], (span) => span.start + span.size / 2 - middle),
  }
}
