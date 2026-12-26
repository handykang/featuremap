import type { Rect, Size } from './minimap'

export interface CanvasCamera {
  x: number
  y: number
  zoom: number
}

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 3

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

export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface CameraFrame {
  stage: Size
  insets: Insets
  maxZoom: number
}

export function frameRect(rect: Rect, { stage, insets, maxZoom }: CameraFrame): CanvasCamera {
  const width = Math.max(stage.width - insets.left - insets.right, 1)
  const height = Math.max(stage.height - insets.top - insets.bottom, 1)
  const zoom = clampZoom(Math.min(width / Math.max(rect.width, 1), height / Math.max(rect.height, 1), maxZoom))
  return {
    zoom,
    x: insets.left + width / 2 - (rect.x + rect.width / 2) * zoom,
    y: insets.top + height / 2 - (rect.y + rect.height / 2) * zoom,
  }
}

const DOT_GAP = 22
const MIN_DOT_GAP_ON_SCREEN = 13.2

export function dotGapOnScreen(zoom: number): number {
  let gap = DOT_GAP * zoom
  while (gap < MIN_DOT_GAP_ON_SCREEN) gap *= 2
  return gap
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
