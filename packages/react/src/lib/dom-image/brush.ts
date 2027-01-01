import type { Point } from '../../model/rounded-path'
import type { Rect } from '../../model/minimap'

export interface Brush {
  context: CanvasRenderingContext2D
  scale: number
  origin: Point
  pictures: ReadonlyMap<HTMLImageElement, HTMLImageElement>
}

export function rectOn({ origin }: Brush, { left, top, width, height }: DOMRect): Rect {
  return { x: left - origin.x, y: top - origin.y, width, height }
}

const CLEAR = /^(?:transparent|none|rgba\(0, 0, 0, 0\))$/

export const isClear = (color: string) => color === '' || CLEAR.test(color)
