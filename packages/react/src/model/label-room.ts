import type { Rect } from './minimap'
import type { Point } from './rounded-path'

export interface PlacedLabel {
  x: number
  y: number
  width: number
  height: number
  corners: readonly Point[]
}

const ARROW_ROOM = 14
const CLEARANCE = 1
const PLACES_ON_LINE = 32
const ENOUGH_ROOM = 3.4
const WORTH_MOVING = 1.02

function distanceTo(center: number, low: number, high: number): number {
  return Math.max(low - center, center - high, 0)
}

function roomBeside(label: PlacedLabel, { x, y, width, height }: Rect): number {
  const across = Math.max(0, distanceTo(label.x, x, x + width) - CLEARANCE) / (label.width / 2)
  const along = Math.max(0, distanceTo(label.y, y, y + height) - CLEARANCE) / (label.height / 2)
  return Math.max(across, along)
}

function roomBetween(a: PlacedLabel, b: PlacedLabel): number {
  const across = Math.max(0, Math.abs(a.x - b.x) - CLEARANCE) / ((a.width + b.width) / 2)
  const along = Math.max(0, Math.abs(a.y - b.y) - CLEARANCE) / ((a.height + b.height) / 2)
  return Math.max(across, along)
}

function rectBetween(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
}

function linesOf({ corners }: PlacedLabel): Rect[] {
  return corners.slice(1).map((corner, index) => rectBetween(corners[index] ?? corner, corner))
}

function arrowOf({ corners }: PlacedLabel): Rect[] {
  const [before, tip] = corners.slice(-2)
  if (!before || !tip) return []
  const back = { x: tip.x + Math.sign(before.x - tip.x) * ARROW_ROOM, y: tip.y + Math.sign(before.y - tip.y) * ARROW_ROOM }
  return [rectBetween(back, tip)]
}

function listPlacesOnLastLine({ x, y, corners }: PlacedLabel): Point[] {
  const [from, to] = corners.slice(-2)
  if (!from || !to) return []
  return Array.from({ length: PLACES_ON_LINE - 1 }, (_, index) => {
    const share = (index + 1) / PLACES_ON_LINE
    return from.y === to.y ? { x: from.x + (to.x - from.x) * share, y } : { x, y: from.y + (to.y - from.y) * share }
  })
}

function listObstacles(labels: readonly PlacedLabel[], areas: readonly Rect[]): Rect[][] {
  const lines = labels.map(linesOf)
  return labels.map((label, index) => [
    ...areas,
    ...arrowOf(label),
    ...lines.flatMap((own, other) => (other === index ? own.slice(0, -1) : own)),
  ])
}

const roomAmong = (label: PlacedLabel, obstacles: readonly Rect[]) =>
  Math.min(...obstacles.map((rect) => roomBeside(label, rect)))

export function moveToRoomiestPlaces(labels: readonly PlacedLabel[], areas: readonly Rect[]): PlacedLabel[] {
  const obstacles = listObstacles(labels, areas)
  const placed = [...labels]
  labels.forEach((label, index) => {
    if (label.width === 0) return
    const others = placed.filter((other, position) => position !== index && other.width > 0)
    const roomAt = (at: PlacedLabel) =>
      Math.min(ENOUGH_ROOM, roomAmong(at, obstacles[index] ?? []), ...others.map((other) => roomBetween(at, other)))
    const start = { label, room: roomAt(label) }
    if (start.room >= ENOUGH_ROOM) return
    const roomiest = listPlacesOnLastLine(label).reduce((best, place) => {
      const moved = { ...label, ...place }
      const room = roomAt(moved)
      return room > best.room * WORTH_MOVING ? { label: moved, room } : best
    }, start)
    placed[index] = roomiest.label
  })
  return placed
}

export function findLabelRooms(labels: readonly PlacedLabel[], areas: readonly Rect[]): number[] {
  const obstacles = listObstacles(labels, areas)
  const roomAlone = labels.map((label, index) => (label.width === 0 ? Infinity : roomAmong(label, obstacles[index] ?? [])))
  const rooms = new Map<number, number>()
  const widestFirst = labels.map((_, index) => index).sort((a, b) => (roomAlone[b] ?? 0) - (roomAlone[a] ?? 0))
  for (const index of widestFirst) {
    const label = labels[index]
    if (!label || label.width === 0) continue
    const besideOthers = [...rooms].flatMap(([other, otherRoom]) => {
      const room = roomBetween(label, labels[other] ?? label)
      return otherRoom > room ? [room] : []
    })
    rooms.set(index, Math.min(roomAlone[index] ?? 0, ...besideOthers))
  }
  return labels.map((_, index) => rooms.get(index) ?? Infinity)
}
