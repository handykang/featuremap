import { indexBoxes, type GrowingBox, type Span } from './growing-boxes'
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
  const reach = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  for (const { across, down } of boxes) {
    reach.left = Math.min(reach.left, across.start + across.startGrowth * ENOUGH_ROOM)
    reach.right = Math.max(reach.right, across.end + across.endGrowth * ENOUGH_ROOM)
    reach.top = Math.min(reach.top, down.start + down.startGrowth * ENOUGH_ROOM)
    reach.bottom = Math.max(reach.bottom, down.end + down.endGrowth * ENOUGH_ROOM)
  }
  return { across: fixedSpan(reach.left, reach.right - reach.left), down: fixedSpan(reach.top, reach.bottom - reach.top) }
}

function everywhereWhileGrowing({ across, down }: GrowingBox): GrowingBox {
  const cover = ({ start, end, startGrowth, endGrowth }: Span): Span => ({
    start: Math.min(start, start + startGrowth * ENOUGH_ROOM),
    end: Math.max(end, end + endGrowth * ENOUGH_ROOM),
    startGrowth: 0,
    endGrowth: 0,
  })
  return { across: cover(across), down: cover(down) }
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

function boxOfEveryPlace({ label, size, corners }: NamedPath): GrowingBox {
  const points = [label, ...corners.slice(-2)]
  const aside = LABEL_BESIDE_LINE + size.width + CLOSER_TO_OWN_LINE
  const half = size.height / 2 + BREATHING_ROOM
  const cover = (values: number[], growth: number): Span => ({ start: Math.min(...values), end: Math.max(...values), startGrowth: -growth, endGrowth: growth })
  return { across: cover(points.map(({ x }) => x), aside), down: cover(points.map(({ y }) => y), half) }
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

type ObstacleKind = 'area' | 'arrow' | 'line' | 'last-line'

interface Obstacle extends GrowingBox {
  owner: number
  kind: ObstacleKind
}

const NO_OWNER = -1

function listObstacles(paths: readonly NamedPath[], areas: readonly Rect[]): Obstacle[] {
  return [
    ...areas.map((area): Obstacle => ({ ...boxOfRect(area), owner: NO_OWNER, kind: 'area' })),
    ...paths.flatMap(({ corners }, owner) => boxesOfArrow(corners).map((box): Obstacle => ({ ...box, owner, kind: 'arrow' }))),
    ...paths.flatMap(({ corners }, owner) =>
      boxesOfLines(corners).map((box, index, lines): Obstacle => ({ ...box, owner, kind: index === lines.length - 1 ? 'last-line' : 'line' })),
    ),
  ]
}

function isInTheWay({ owner, kind }: Obstacle, index: number, side: LabelSide): boolean {
  return owner !== index || kind === 'line' || (kind === 'arrow' && side === 'on')
}

export function placeLabels(paths: readonly NamedPath[], { areas, frames, wantedScale = ENOUGH_ROOM }: LabelSurroundings): RoomyLabel[] {
  const wanted = Math.min(wantedScale, ENOUGH_ROOM)
  const obstacles = listObstacles(paths, areas)
  const nearby = indexBoxes(obstacles, ENOUGH_ROOM)
  const named = paths.flatMap(({ size }, index) => (size.width > 0 ? [index] : []))
  const namesNearby = indexBoxes(named.map((index) => ({ ...boxOfEveryPlace(paths[index]!), index })), ENOUGH_ROOM)
  const placed = paths.map(({ label, size }) => ({ place: { ...label, side: 'on' } as LabelPlace, box: boxOfLabel({ ...label, side: 'on' }, size) }))

  const roomAmong = (box: GrowingBox, others: readonly GrowingBox[], enough: number, uselessBelow = 0) => {
    let room = Math.min(enough, roomInside(box, frames))
    for (const other of others) {
      room = Math.min(room, roomBetween(box, other))
      if (room <= uselessBelow) return room
    }
    return room
  }

  const roomiestOf = (index: number, { size }: NamedPath, places: readonly LabelPlace[]) => {
    const side = places[0]?.side ?? 'on'
    const boxes = places.map((place) => boxOfLabel(place, size))
    const reach = reachOf(boxes)
    const near: GrowingBox[] = nearby(reach).filter((obstacle) => isInTheWay(obstacle, index, side) && roomBetween(reach, obstacle) < ENOUGH_ROOM)
    for (const { index: other } of namesNearby(reach)) {
      const { box } = placed[other]!
      if (other !== index && roomBetween(reach, box) < ENOUGH_ROOM) near.push(box)
    }
    let best: { place: LabelPlace; box: GrowingBox; room: number } | null = null
    for (const [position, box] of boxes.entries()) {
      const room = roomAmong(box, near, ENOUGH_ROOM, best ? best.room + SAME_ROOM : 0)
      if (!best || room > best.room + SAME_ROOM) best = { place: places[position]!, box, room }
      if (best.room >= ENOUGH_ROOM) break
    }
    return best
  }
  for (const index of named) {
    const path = paths[index]!
    const { onLine, besideLine } = listPlaces(path)
    const onIt = roomiestOf(index, path, onLine)
    const besideIt = onIt && onIt.room < wanted ? roomiestOf(index, path, besideLine) : null
    const chosen = besideIt && onIt && besideIt.room > onIt.room + SAME_ROOM ? besideIt : onIt
    if (chosen) placed[index] = chosen
  }

  const roomAmongObstacles = (index: number): number => {
    const { place, box } = placed[index]!
    const blocking = (candidates: readonly Obstacle[]) => candidates.filter((obstacle) => isInTheWay(obstacle, index, place.side))
    const room = roomAmong(box, blocking(nearby(everywhereWhileGrowing(box))), Infinity)
    return room < ENOUGH_ROOM ? room : roomAmong(box, blocking(obstacles), Infinity)
  }
  const rooms = new Map(named.map((index) => [index, roomAmongObstacles(index)]))
  const roomiestFirst = [...named].sort((a, b) => rooms.get(b)! - rooms.get(a)!)
  roomiestFirst.forEach((index, rank) => {
    const { box } = placed[index]!
    let room = rooms.get(index)!
    for (const other of roomiestFirst.slice(0, rank)) {
      const between = roomBetween(box, placed[other]!.box)
      if (between < room && rooms.get(other)! > between) room = between
    }
    rooms.set(index, room)
  })
  return placed.map(({ place }, index) => ({ ...place, room: rooms.get(index) ?? Infinity }))
}
