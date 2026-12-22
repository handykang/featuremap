import type { Rect, Size } from './minimap'

export interface CanvasCamera {
  x: number
  y: number
  zoom: number
}

export const MIN_ZOOM = 0.45
export const MAX_ZOOM = 1.65

export function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100))
}

/** Zooms by `delta` while the canvas point under `anchor` stays where it is on screen. */
export function zoomAt(
  camera: CanvasCamera,
  delta: number,
  anchor: { x: number; y: number },
): CanvasCamera {
  const zoom = clampZoom(camera.zoom + delta)
  const ratio = zoom / camera.zoom
  return {
    zoom,
    x: anchor.x - (anchor.x - camera.x) * ratio,
    y: anchor.y - (anchor.y - camera.y) * ratio,
  }
}

const POPOVER_GAP = 12
const POPOVER_MARGIN = 8

/** Places a popover beside a card (right first, then left) and keeps it inside the stage. */
export function placeBeside(card: Rect, popover: Size, stage: Size): { left: number; top: number } {
  const right = card.x + card.width + POPOVER_GAP
  const left = card.x - POPOVER_GAP - popover.width
  const maxLeft = stage.width - popover.width - POPOVER_MARGIN
  const maxTop = stage.height - popover.height - POPOVER_MARGIN
  const preferred = right <= maxLeft ? right : left >= POPOVER_MARGIN ? left : maxLeft
  return {
    left: Math.max(POPOVER_MARGIN, preferred),
    top: Math.max(POPOVER_MARGIN, Math.min(card.y, maxTop)),
  }
}
