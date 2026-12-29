import type { Rect, Size } from './minimap'
import type { Point } from './rounded-path'

export type LabelSide = 'on' | 'left' | 'right'

export interface LabelPlace extends Point {
  side: LabelSide
}

export interface NamedPath {
  label: Point
  size: Size
  corners: readonly Point[]
}

export interface RoomyLabel extends LabelPlace {
  room: number
}

interface Span {
  start: number
  end: number
  startGrowth: number
  endGrowth: number
}

interface GrowingBox {
  across: Span
  down: Span
}

export const ARROW_LENGTH_PER_SCALE = 12
export const BREATHING_ROOM = 1
export const LABEL_BESIDE_LINE = 8
const ARROW_HALF_BREADTH_PER_SCALE = 6
const CLOSER_TO_OWN_LINE = 6
const CLEARANCE = 1
const PLACES_ON_LINE = 48
const SAME_ROOM = 0.001
const ENOUGH_ROOM = 3.4

const fixedSpan = (start: number, length: number): Span => ({ start, end: start + length, startGrowth: 0, endGrowth: 0 })
const growingSpan = (center: number, startGrowth: number, endGrowth: number): Span => ({ start: center, end: center, startGrowth, endGrowth })

function roomBefore(first: Span, second: Span): number {
  const gap = second.start - first.end - CLEARANCE
  const growth = first.endGrowth - second.startGrowth
  if (gap < 0) return 0
  return growth <= 0 ? Infinity : gap / growth
}

function roomBetween(a: GrowingBox, b: GrowingBox): number {
  return Math.max(roomBefore(a.across, b.across), roomBefore(b.across, a.across), roomBefore(a.down, b.down), roomBefore(b.down, a.down))
}

function boxOfLabel({ x, y, side }: LabelPlace, { width, height }: Size): GrowingBox {
  const halfHeight = height / 2 + BREATHING_ROOM
  const down = growingSpan(y, -halfHeight, halfHeight)
  if (side === 'on') return { across: growingSpan(x, -width / 2 - BREATHING_ROOM, width / 2 + BREATHING_ROOM), down }
  const near = LABEL_BESIDE_LINE - BREATHING_ROOM
  const far = LABEL_BESIDE_LINE + width + CLOSER_TO_OWN_LINE
  return { across: side === 'right' ? growingSpan(x, near, far) : growingSpan(x, -far, -near), down }
}

function reachOf(boxes: readonly GrowingBox[]): GrowingBox {
  const cover = (spans: readonly Span[]): Span => {
    const start = Math.min(...spans.map((span) => span.start + span.startGrowth * ENOUGH_ROOM))
    const end = Math.max(...spans.map((span) => span.end + span.endGrowth * ENOUGH_ROOM))
    return { start, end, startGrowth: 0, endGrowth: 0 }
  }
  return { across: cover(boxes.map(({ across }) => across)), down: cover(boxes.map(({ down }) => down)) }
}

function boxOfRect({ x, y, width, height }: Rect): GrowingBox {
  return { across: fixedSpan(x, width), down: fixedSpan(y, height) }
}

function boxesOfLines(corners: readonly Point[]): GrowingBox[] {
  return corners.slice(1).map((to, index) => {
    const from = corners[index] ?? to
    return boxOfRect({ x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(from.x - to.x), height: Math.abs(from.y - to.y) })
  })
}

function boxesOfArrow(corners: readonly Point[]): GrowingBox[] {
  const [before, tip] = corners.slice(-2)
  if (!before || !tip) return []
  const along = (from: number, to: number) =>
    from < to ? growingSpan(to, -ARROW_LENGTH_PER_SCALE, 0) : growingSpan(to, 0, ARROW_LENGTH_PER_SCALE)
  const aside = (center: number) => growingSpan(center, -ARROW_HALF_BREADTH_PER_SCALE, ARROW_HALF_BREADTH_PER_SCALE)
  return before.y === tip.y
    ? [{ across: along(before.x, tip.x), down: aside(tip.y) }]
    : [{ across: aside(tip.x), down: along(before.y, tip.y) }]
}

function listPlaces({ label, size, corners }: NamedPath): { onLine: LabelPlace[]; besideLine: LabelPlace[] } {
  const start: LabelPlace = { ...label, side: 'on' }
  const [from, to] = corners.slice(-2)
  if (!from || !to) return { onLine: [start], besideLine: [] }
  const isLevel = from.y === to.y
  const half = (isLevel ? size.width : size.height) / 2 + BREATHING_ROOM
  const evenly = Array.from({ length: PLACES_ON_LINE - 1 }, (_, index) => (index + 1) / PLACES_ON_LINE)
  const points = [half / (half * 2 + ARROW_LENGTH_PER_SCALE), 0.5, ...evenly].map((share) =>
    isLevel ? { x: from.x + (to.x - from.x) * share, y: label.y } : { x: label.x, y: from.y + (to.y - from.y) * share },
  )
  const placesAt = (side: LabelSide) => points.map((point): LabelPlace => ({ ...point, side }))
  return { onLine: [start, ...placesAt('on')], besideLine: isLevel ? [] : [...placesAt('right'), ...placesAt('left')] }
}

function roomInside({ across }: GrowingBox, frames: readonly Rect[]): number {
  const own = frames.find(({ x, width }) => x <= across.start && across.end <= x + width)
  if (!own) return Infinity
  const toLeft = across.startGrowth < 0 ? (across.start - own.x) / -across.startGrowth : Infinity
  const toRight = across.endGrowth > 0 ? (own.x + own.width - across.end) / across.endGrowth : Infinity
  return Math.min(toLeft, toRight)
}

export interface LabelSurroundings {
  areas: readonly Rect[]
  frames: readonly Rect[]
  wantedScale?: number | undefined
}

export function placeLabels(paths: readonly NamedPath[], { areas, frames, wantedScale = ENOUGH_ROOM }: LabelSurroundings): RoomyLabel[] {
  const wanted = Math.min(wantedScale, ENOUGH_ROOM)
  const areaBoxes = areas.map(boxOfRect)
  const lineBoxes = paths.map(({ corners }) => boxesOfLines(corners))
  const arrowBoxes = paths.map(({ corners }) => boxesOfArrow(corners))
  const isNamed = ({ size }: NamedPath) => size.width > 0

  const boxesAround = (index: number, side: LabelSide) => [
    ...areaBoxes,
    ...arrowBoxes.flatMap((arrow, other) => (other === index && side !== 'on' ? [] : arrow)),
    ...lineBoxes.flatMap((lines, other) => (other === index ? lines.slice(0, -1) : lines)),
  ]
  const roomAmong = (box: GrowingBox, others: readonly GrowingBox[], enough: number, uselessBelow = 0) => {
    let room = Math.min(enough, roomInside(box, frames))
    for (const other of others) {
      room = Math.min(room, roomBetween(box, other))
      if (room <= uselessBelow) return room
    }
    return room
  }

  const placed = paths.map(({ label, size }) => ({ place: { ...label, side: 'on' } as LabelPlace, box: boxOfLabel({ ...label, side: 'on' }, size) }))
  paths.forEach((path, index) => {
    if (!isNamed(path)) return
    const otherLabels = placed.flatMap(({ box }, other) => {
      const own = paths[other]
      return other !== index && own && isNamed(own) ? [box] : []
    })
    const roomiestOf = (places: readonly LabelPlace[]) => {
      const reach = reachOf(places.map((place) => boxOfLabel(place, path.size)))
      const near = [...boxesAround(index, places[0]?.side ?? 'on'), ...otherLabels].filter((box) => roomBetween(reach, box) < ENOUGH_ROOM)
      let best: { place: LabelPlace; box: GrowingBox; room: number } | null = null
      for (const place of places) {
        const box = boxOfLabel(place, path.size)
        const room = roomAmong(box, near, ENOUGH_ROOM, best ? best.room + SAME_ROOM : 0)
        if (!best || room > best.room + SAME_ROOM) best = { place, box, room }
        if (best.room >= ENOUGH_ROOM) break
      }
      return best
    }
    const { onLine, besideLine } = listPlaces(path)
    const onIt = roomiestOf(onLine)
    const besideIt = onIt && onIt.room < wanted ? roomiestOf(besideLine) : null
    const chosen = besideIt && onIt && besideIt.room > onIt.room + SAME_ROOM ? besideIt : onIt
    if (chosen) placed[index] = chosen
  })

  const roomAlone = placed.map(({ place, box }, index) => roomAmong(box, boxesAround(index, place.side), Infinity))
  const rooms = new Map<number, number>()
  const roomiestFirst = paths.map((_, index) => index).sort((a, b) => (roomAlone[b] ?? 0) - (roomAlone[a] ?? 0))
  for (const index of roomiestFirst) {
    const [path, own] = [paths[index], placed[index]]
    if (!path || !own || !isNamed(path)) continue
    const besideOthers = [...rooms].flatMap(([other, otherRoom]) => {
      const room = roomBetween(own.box, placed[other]?.box ?? own.box)
      return otherRoom > room ? [room] : []
    })
    rooms.set(index, Math.min(roomAlone[index] ?? 0, ...besideOthers))
  }
  return placed.map(({ place }, index) => ({ ...place, room: rooms.get(index) ?? Infinity }))
}
