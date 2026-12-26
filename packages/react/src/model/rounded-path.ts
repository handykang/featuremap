export interface Point {
  x: number
  y: number
}

const CORNER_RADIUS = 8

function isSamePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}

function isOnStraightLine(a: Point, b: Point, c: Point): boolean {
  return (a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)
}

export function mergeStraightPoints(points: readonly Point[]): Point[] {
  const merged: Point[] = []
  for (const point of points) {
    const last = merged.at(-1)
    if (last && isSamePoint(last, point)) continue
    const beforeLast = merged.at(-2)
    if (last && beforeLast && isOnStraightLine(beforeLast, last, point)) merged.pop()
    merged.push(point)
  }
  return merged
}

function moveToward(from: Point, to: Point, distance: number): Point {
  return {
    x: from.x + Math.sign(to.x - from.x) * distance,
    y: from.y + Math.sign(to.y - from.y) * distance,
  }
}

function distanceBetween(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

export function roundedPath(points: readonly Point[]): string {
  return points
    .map((corner, index) => {
      const previous = points[index - 1]
      const next = points[index + 1]
      if (!previous) return `M ${corner.x} ${corner.y}`
      if (!next) return `L ${corner.x} ${corner.y}`
      const radius = Math.min(
        CORNER_RADIUS,
        distanceBetween(previous, corner) / 2,
        distanceBetween(corner, next) / 2,
      )
      const start = moveToward(corner, previous, radius)
      const end = moveToward(corner, next, radius)
      return `L ${start.x} ${start.y} Q ${corner.x} ${corner.y} ${end.x} ${end.y}`
    })
    .join(' ')
}
