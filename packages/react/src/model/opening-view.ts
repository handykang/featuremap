import { clampZoom } from './canvas-camera'
import type { FlowDirection } from './canvas-layout'
import type { Size } from './minimap'

export const FIT_ZOOM = 1.4
const READABLE_ZOOM = 0.3
const TWO_COLUMNS_ROOM = 72

export interface OpeningView {
  kind: 'whole' | 'corner' | 'two-columns'
  zoom: number
}

export function zoomToFit(content: Size, area: Size): number {
  return clampZoom(Math.min(area.width / Math.max(content.width, 1), area.height / Math.max(content.height, 1), FIT_ZOOM))
}

export function chooseOpeningView(content: Size, area: Size, cardWidth: number, direction: FlowDirection): OpeningView {
  const whole = zoomToFit(content, area)
  if (whole >= READABLE_ZOOM) return { kind: 'whole', zoom: whole }
  if (direction === 'downward') return { kind: 'two-columns', zoom: area.width / (cardWidth * 2 + TWO_COLUMNS_ROOM) }
  return { kind: 'corner', zoom: READABLE_ZOOM }
}
