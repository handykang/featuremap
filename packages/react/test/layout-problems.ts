import type { Card, Edge, Flow } from '@featuremap/schema/browser'
import type { CanvasLayout, PositionedEdge, PositionedUse } from '../src/model/canvas-layout'
import type { Rect } from '../src/model/minimap'
import { LABEL_BESIDE_LINE } from '../src/model/label-room'
import { measureLabel } from '../src/model/label-text'

const ARROW_LENGTH = 11.5
const ARROW_HALF_BREADTH = 5.7
const BUNDLE_HEADER = 50

interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export type Cell = [id: string, col: number, row: number]
export type Link = [from: string, to: string, label?: string]

export function flowOf(id: string, cells: Cell[], links: Link[]): Flow {
  return {
    id,
    title: id,
    cards: cells.map(([cardId, col, row]): Card => ({ id: cardId, title: cardId, position: { col, row } })),
    edges: links.map(([from, to, label]): Edge => ({ from, to, ...(label ? { label } : {}) })),
  }
}

export function cornersOf({ path }: PositionedEdge): Array<[number, number]> {
  const commands = [...path.matchAll(/([MLQ]) ([-\d. ]+)/g)].map(([, type, args]) => ({
    type,
    numbers: (args ?? '').trim().split(' ').map(Number),
  }))
  return commands.flatMap(({ type, numbers: [x = NaN, y = NaN] }, index): Array<[number, number]> => {
    const isCurveStart = type === 'L' && commands[index + 1]?.type === 'Q'
    return isCurveStart ? [] : [[x, y]]
  })
}

function segmentsOf(edge: PositionedEdge): Segment[] {
  const corners = cornersOf(edge)
  return corners.slice(1).map(([x2, y2], index) => {
    const [x1, y1] = corners[index] ?? [NaN, NaN]
    return { x1, y1, x2, y2 }
  })
}

function boxOf({ x1, y1, x2, y2 }: Segment): Box {
  return { left: Math.min(x1, x2), top: Math.min(y1, y2), right: Math.max(x1, x2), bottom: Math.max(y1, y2) }
}

function doOverlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

function labelBox({ labelLines = [], labelX, labelY, labelSide }: PositionedEdge, scale = 1): Box {
  const size = measureLabel(labelLines)
  const [width, height, beside] = [size.width * scale, size.height * scale, LABEL_BESIDE_LINE * scale]
  const left = labelSide === 'on' ? labelX - width / 2 : labelSide === 'right' ? labelX + beside : labelX - beside - width
  return { left, right: left + width, top: labelY - height / 2, bottom: labelY + height / 2 }
}

function arrowBox(edge: PositionedEdge, scale: number): Box {
  const { x1, y1, x2, y2 } = segmentsOf(edge).at(-1) ?? { x1: 0, y1: 0, x2: 0, y2: 0 }
  const [length, half] = [ARROW_LENGTH * scale, ARROW_HALF_BREADTH * scale]
  const back = { x: x2 + Math.sign(x1 - x2) * length, y: y2 + Math.sign(y1 - y2) * length }
  const [aside, down] = y1 === y2 ? [0, half] : [half, 0]
  return { left: Math.min(x2, back.x) - aside, right: Math.max(x2, back.x) + aside, top: Math.min(y2, back.y) - down, bottom: Math.max(y2, back.y) + down }
}

function sharedLength(a: Segment, b: Segment): number {
  const first = boxOf(a)
  const second = boxOf(b)
  const isSameColumn = a.x1 === a.x2 && b.x1 === b.x2 && a.x1 === b.x1
  const isSameRow = a.y1 === a.y2 && b.y1 === b.y2 && a.y1 === b.y1
  if (isSameColumn) return Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top)
  if (isSameRow) return Math.min(first.right, second.right) - Math.max(first.left, second.left)
  return 0
}

const boxOfRect = ({ x, y, width, height }: Rect): Box => ({ left: x, top: y, right: x + width, bottom: y + height })

function findOverlaps(boxes: ReadonlyArray<{ id: string; box: Box }>): string[] {
  return boxes.flatMap((one, index) =>
    boxes.slice(index + 1).flatMap((other) => (doOverlap(one.box, other.box) ? [`${one.id} covers ${other.id}`] : [])),
  )
}

export function findBundleProblems({ width, height, cards, nested, lines }: PositionedUse): string[] {
  const boxes = [
    ...cards.map((card) => ({ id: card.card.id, box: boxOfRect(card) })),
    ...nested.map((place) => ({ id: place.use.id, box: boxOfRect(place) })),
  ]
  const outside = boxes.flatMap(({ id, box }) =>
    box.left < 0 || box.top < BUNDLE_HEADER || box.right > width || box.bottom > height ? [`${id} is outside`] : [],
  )
  const crossed = lines.flatMap(({ key, corners }) =>
    corners.slice(1).flatMap((to, index) => {
      const from = corners[index] ?? to
      const line = boxOf({ x1: from.x, y1: from.y, x2: to.x, y2: to.y })
      const isOutside = line.left < 0 || line.top < BUNDLE_HEADER || line.right > width || line.bottom > height
      return [
        ...(from.x !== to.x && from.y !== to.y ? [`line ${key} is slanted`] : []),
        ...(isOutside ? [`line ${key} is outside`] : []),
        ...boxes.flatMap(({ id, box }) => (doOverlap(line, box) ? [`line ${key} crosses ${id}`] : [])),
      ]
    }),
  )
  return [...outside, ...findOverlaps(boxes), ...crossed]
}

export function findProblems(layout: CanvasLayout): string[] {
  const nameOf = (edge: PositionedEdge) => `${edge.from}->${edge.to}(${edge.label ?? ''})`
  const cards = [
    ...layout.nodes.map((node) => ({ id: node.card.id, box: boxOfRect(node) })),
    ...layout.uses.map((use) => ({ id: use.use.id, box: boxOfRect(use) })),
  ]
  const labelled = layout.edges.filter((edge) => edge.label)
  const problems = findOverlaps(cards)
  layout.edges.forEach((edge, index) => {
    const segments = segmentsOf(edge)
    for (const segment of segments) {
      if (segment.x1 !== segment.x2 && segment.y1 !== segment.y2) problems.push(`${nameOf(edge)} is slanted`)
      for (const card of cards) {
        if (doOverlap(boxOf(segment), card.box)) problems.push(`${nameOf(edge)} crosses card ${card.id}`)
      }
      for (const other of labelled) {
        if (other !== edge && doOverlap(boxOf(segment), labelBox(other))) {
          problems.push(`${nameOf(edge)} crosses label of ${nameOf(other)}`)
        }
      }
    }
    for (const other of layout.edges.slice(index + 1)) {
      if (other.from === edge.from) continue
      const isMerged = segments.some((a) => segmentsOf(other).some((b) => sharedLength(a, b) > 0))
      if (isMerged) problems.push(`${nameOf(edge)} hides ${nameOf(other)}`)
    }
  })
  for (const edge of labelled) {
    const box = labelBox(edge)
    if (cards.some((card) => doOverlap(box, card.box))) problems.push(`label of ${nameOf(edge)} covers a card`)
    if (labelled.some((other) => other !== edge && doOverlap(box, labelBox(other)))) {
      problems.push(`label of ${nameOf(edge)} covers another label`)
    }
    const sitsOnLine = segmentsOf(edge).some((segment) => {
      const line = boxOf(segment)
      return (
        line.left <= edge.labelX &&
        edge.labelX <= line.right &&
        line.top <= edge.labelY &&
        edge.labelY <= line.bottom
      )
    })
    if (!sitsOnLine) problems.push(`label of ${nameOf(edge)} is off its line`)
  }
  return problems
}

export function findCrowdedLabels(layout: CanvasLayout, scale: number): string[] {
  const shown = layout.edges.filter((edge) => edge.label && edge.labelRoom >= scale)
  const cards = layout.nodes.map((node) => ({ left: node.x, top: node.y, right: node.x + node.width, bottom: node.y + node.height }))
  return shown.flatMap((edge, index) => {
    const box = labelBox(edge, scale)
    const ownTurns = segmentsOf(edge).slice(0, -1)
    const lines = [...layout.edges.filter((other) => other !== edge).flatMap(segmentsOf), ...ownTurns].map(boxOf)
    const others = shown.slice(index + 1).map((other) => labelBox(other, scale))
    const arrows = layout.edges.map((other) => arrowBox(other, scale))
    const isInFlow = layout.lanes.some(({ x, width }) => box.left >= x && box.right <= x + width)
    return !isInFlow || [...cards, ...lines, ...others, ...arrows].some((other) => doOverlap(box, other)) ? [`${edge.label} at ${scale}`] : []
  })
}

export const GRID: Cell[] = [
  ['a', 0, 0],
  ['b', 1, 0],
  ['c', 2, 0],
  ['d', 0, 1],
  ['e', 1, 1],
  ['f', 2, 1],
  ['g', 0, 2],
  ['h', 2, 2],
]

function seededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

export function randomFlow(seed: number): Flow {
  const random = seededRandom(seed)
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)] as T
  const cells = Array.from({ length: 16 }, (_, index): Cell => [`n${index}`, index % 4, Math.floor(index / 4)]).filter(
    () => random() > 0.3,
  )
  const ids = cells.map(([id]) => id)
  const links = Array.from({ length: 14 }, (_, index): Link => [
    pick(ids),
    pick(ids),
    pick([`go ${index}`, undefined, `기획전 프로그램 선택 ${index}`]),
  ])
  return flowOf(`flow-${seed}`, cells, links)
}
