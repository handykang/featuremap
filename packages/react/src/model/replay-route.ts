import type { CanvasLayout, PositionedCard, PositionedEdge } from './canvas-layout'
import { mergeStraightPoints, type Point } from './rounded-path'

export interface CardRoute {
  inside: Point[]
  connection: Point[]
  isConnected: boolean
}

const SAMPLES_PER_BEND = 8
const PATH_TOKEN = /([MLQC])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/gi

function bezierPoint(controls: readonly Point[], t: number): Point {
  let level = [...controls]
  while (level.length > 1) {
    level = level.slice(1).map((next, index) => {
      const previous = level[index]!
      return { x: previous.x + (next.x - previous.x) * t, y: previous.y + (next.y - previous.y) * t }
    })
  }
  return level[0]!
}

export function pointsOfPath(path: string): Point[] {
  const points: Point[] = []
  let command = 'M'
  let numbers: number[] = []
  const pointsNeeded = () => (command === 'C' ? 3 : command === 'Q' ? 2 : 1)
  for (const [token, letter] of path.matchAll(PATH_TOKEN)) {
    if (letter) {
      command = letter.toUpperCase()
      numbers = []
      continue
    }
    numbers.push(Number(token))
    if (numbers.length < pointsNeeded() * 2) continue
    const targets = numbers.flatMap((x, index) => (index % 2 === 0 ? [{ x, y: numbers[index + 1]! }] : []))
    numbers = []
    const start = points.at(-1)
    if (targets.length === 1 || !start) points.push(...targets.slice(-1))
    else {
      const controls = [start, ...targets]
      for (let sample = 1; sample <= SAMPLES_PER_BEND; sample += 1) points.push(bezierPoint(controls, sample / SAMPLES_PER_BEND))
    }
  }
  return points
}

export function lengthOf(points: readonly Point[]): number {
  return points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index]!.x, point.y - points[index]!.y), 0)
}

export function pointsUpTo(points: readonly Point[], distance: number): Point[] {
  const first = points[0]
  if (!first) return []
  const walked = [first]
  let left = Math.max(0, distance)
  for (const [index, next] of points.slice(1).entries()) {
    const from = points[index]!
    const length = Math.hypot(next.x - from.x, next.y - from.y)
    if (length >= left) {
      const share = length > 0 ? left / length : 0
      walked.push({ x: from.x + (next.x - from.x) * share, y: from.y + (next.y - from.y) * share })
      return walked
    }
    walked.push(next)
    left -= length
  }
  return walked
}

function findEdge(layout: CanvasLayout, from: string, to: string): { edge: PositionedEdge; isReversed: boolean } | null {
  const forward = layout.edges.find((edge) => edge.from === from && edge.to === to)
  if (forward) return { edge: forward, isReversed: false }
  const backward = layout.edges.find((edge) => edge.from === to && edge.to === from)
  return backward ? { edge: backward, isReversed: true } : null
}

function rightAngle(from: Point, to: Point): Point[] {
  return mergeStraightPoints([from, { x: to.x, y: from.y }, to])
}

function centerOf({ x, y, width, height }: PositionedCard): Point {
  return { x: x + width / 2, y: y + height / 2 }
}

function connectionBetween(layout: CanvasLayout, from: PositionedCard, to: PositionedCard): Omit<CardRoute, 'inside'> {
  const found = findEdge(layout, from.card.id, to.card.id)
  if (!found) return { connection: rightAngle(centerOf(from), centerOf(to)), isConnected: false }
  const points = pointsOfPath(found.edge.path)
  return { connection: found.isReversed ? points.reverse() : points, isConnected: true }
}

export function routeThroughCards(layout: CanvasLayout, cards: readonly PositionedCard[]): CardRoute[] {
  const routes: CardRoute[] = []
  for (const [index, to] of cards.slice(1).entries()) {
    const connected = connectionBetween(layout, cards[index]!, to)
    const leaveAt = connected.connection[0]!
    const arrivedAt = routes.at(-1)?.connection.at(-1) ?? leaveAt
    routes.push({ ...connected, inside: rightAngle(arrivedAt, leaveAt) })
  }
  return routes
}

export function walkRoute({ inside, connection }: CardRoute, progress: number): { position: Point; trail: Point[] } {
  const insideLength = lengthOf(inside)
  const distance = progress * (insideLength + lengthOf(connection))
  const isInside = distance < insideLength
  const walked = pointsUpTo(isInside ? inside : connection, isInside ? distance : distance - insideLength)
  return { position: walked.at(-1)!, trail: isInside ? [] : walked }
}
