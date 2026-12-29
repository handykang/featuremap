import type { Rect } from './minimap'
import type { Point } from './rounded-path'

export interface EdgeGeometry {
  path: string
  corners?: readonly Point[]
  labelX: number
  labelY: number
}

export function curveBetween(from: Rect, to: Rect): EdgeGeometry {
  const dx = to.x - from.x
  const dy = to.y - from.y

  if (Math.abs(dx) >= Math.abs(dy) && dx >= 0) {
    const startX = from.x + from.width
    const startY = from.y + from.height / 2
    const endX = to.x
    const endY = to.y + to.height / 2
    const bend = Math.max(36, Math.abs(endX - startX) * 0.45)
    return {
      path: `M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`,
      labelX: (startX + endX) / 2,
      labelY: (startY + endY) / 2 - 14,
    }
  }

  if (Math.abs(dx) >= Math.abs(dy) && dx < 0) {
    const startX = from.x + from.width / 2
    const startY = from.y + from.height
    const endX = to.x + to.width / 2
    const endY = to.y + to.height
    const drop = 44
    return {
      path: `M ${startX} ${startY} C ${startX} ${startY + drop}, ${endX} ${endY + drop}, ${endX} ${endY}`,
      labelX: (startX + endX) / 2,
      labelY: Math.max(startY, endY) + drop - 10,
    }
  }

  if (dy >= 0) {
    const startX = from.x + from.width / 2
    const startY = from.y + from.height
    const endX = to.x + to.width / 2
    const endY = to.y
    const bend = Math.max(28, Math.abs(endY - startY) * 0.45)
    return {
      path: `M ${startX} ${startY} C ${startX} ${startY + bend}, ${endX} ${endY - bend}, ${endX} ${endY}`,
      labelX: (startX + endX) / 2,
      labelY: (startY + endY) / 2,
    }
  }

  const startX = from.x + from.width / 2
  const startY = from.y
  const endX = to.x + to.width / 2
  const endY = to.y + to.height
  const bend = Math.max(28, Math.abs(startY - endY) * 0.45)
  return {
    path: `M ${startX} ${startY} C ${startX} ${startY - bend}, ${endX} ${endY + bend}, ${endX} ${endY}`,
    labelX: (startX + endX) / 2,
    labelY: (startY + endY) / 2,
  }
}
