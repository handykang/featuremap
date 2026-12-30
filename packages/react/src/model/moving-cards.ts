import type { GridPoint } from './board-plan'
import type { CanvasCamera } from './canvas-camera'
import type { CanvasLayout } from './canvas-layout'
import type { Rect, Size } from './minimap'
import type { Point } from './rounded-path'

export interface CardGroup {
  flowId: string
  ids: readonly string[]
  leadId: string
}

export interface MovingCards extends CardGroup {
  by: 'pointer' | 'keyboard'
  isRedrawn: boolean
}

export interface PlacedOnCanvas extends Rect {
  flowId: string
  id: string
  title: string
}

export function listPlaced({ nodes, uses }: Pick<CanvasLayout, 'nodes' | 'uses'>, flowId?: string): PlacedOnCanvas[] {
  const all = [
    ...nodes.map(({ card, flowId, x, y, width, height }) => ({ flowId, id: card.id, title: card.title, x, y, width, height })),
    ...uses.map(({ use, source, flowId, x, y, width, height }) => ({ flowId, id: use.id, title: source.title, x, y, width, height })),
  ]
  return flowId === undefined ? all : all.filter((item) => item.flowId === flowId)
}

export const toWorld = ({ x, y }: Point, camera: CanvasCamera): Point => ({ x: (x - camera.x) / camera.zoom, y: (y - camera.y) / camera.zoom })

export const toScreen = ({ x, y }: Point, camera: CanvasCamera): Point => ({ x: camera.x + x * camera.zoom, y: camera.y + y * camera.zoom })

export const doTouch = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

export const hasPoint = ({ x, y, width, height }: Rect, point: Point) => point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height

export function rectBetween(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
}

export function unionOf(rects: readonly Rect[]): Rect {
  const [x, y] = [Math.min(...rects.map((rect) => rect.x)), Math.min(...rects.map((rect) => rect.y))]
  return {
    x,
    y,
    width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x,
    height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y,
  }
}

const EDGE_BAND = 56
const EDGE_SPEED = 900

function pushAlong(at: number, length: number, low: number, high: number): number {
  const intoStart = Math.min(1, (EDGE_BAND - at) / EDGE_BAND)
  const intoEnd = Math.min(1, (at - (length - EDGE_BAND)) / EDGE_BAND)
  if (intoStart > 0 && low < EDGE_BAND) return intoStart * EDGE_SPEED
  if (intoEnd > 0 && high > length - EDGE_BAND) return -intoEnd * EDGE_SPEED
  return 0
}

export function edgePush(pointer: Point, stage: Size, reach: Rect): Point {
  return {
    x: pushAlong(pointer.x, stage.width, reach.x, reach.x + reach.width),
    y: pushAlong(pointer.y, stage.height, reach.y, reach.y + reach.height),
  }
}

const ARROWS: Partial<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

export function stepOfArrow(key: string, isDownward: boolean): GridPoint | null {
  const arrow = ARROWS[key]
  if (!arrow) return null
  return isDownward ? { col: arrow.y, row: arrow.x } : { col: arrow.x, row: arrow.y }
}

export function pickFlowCards(items: readonly PlacedOnCanvas[], area: Rect, flowId: string | null): { flowId: string; ids: string[] } | null {
  const hits = items.filter((item) => doTouch(item, area) && (flowId === null || item.flowId === flowId))
  const counts = new Map<string, string[]>()
  for (const { flowId: owner, id } of hits) counts.set(owner, [...(counts.get(owner) ?? []), id])
  const [most] = [...counts].sort(([, a], [, b]) => b.length - a.length)
  return most ? { flowId: most[0], ids: most[1] } : null
}
