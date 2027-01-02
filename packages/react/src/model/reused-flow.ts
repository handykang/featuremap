import { listEntryCards, type Card, type Flow, type FlowUse } from '@featuremap/schema/browser'
import { drawGrid } from './board-drawing'
import { connectItems, createBoardPlanner, listFlowEdges, NO_LABEL, placeOnGrid, turnSize, type Grid, type PlacedItem } from './board-plan'
import type { FlowDirection } from './canvas-layout'
import type { CardShape } from './card-shape'
import type { GridMetrics } from './lane-plan'
import type { Rect, Size } from './minimap'
import type { Point } from './rounded-path'

export interface ReusedCard extends Rect {
  card: Card
  isEntry: boolean
  isExit: boolean
}

export interface NestedUse extends Rect {
  use: FlowUse
  source: Flow
}

interface ReusedLine {
  key: string
  path: string
  corners: readonly Point[]
}

export interface ReusedBundle extends Size {
  cards: ReusedCard[]
  nested: NestedUse[]
  lines: ReusedLine[]
}

interface BundleOptions {
  sources: readonly Flow[]
  shape: CardShape
  direction: FlowDirection
  hasRoutes: boolean
}

const REUSED_SCALE = 0.56
const SMALLEST_REUSED_CARD = { width: 150, height: 104 }
const NESTED_HEIGHT = 64
const BUNDLE_MIN_WIDTH = 280
const HEADER_HEIGHT = 56
const NOTE_HEIGHT = 44
const BUNDLE_PADDING = 14
const COL_GAP = 34
const ROW_GAP = 26
const LINE_MARGIN = 10
const MOST_COLUMNS = 4
const NO_CHANGES: ReadonlyMap<string, never> = new Map<string, never>()

function smallCardShape({ width, height, checksRow = 0 }: CardShape): CardShape {
  return {
    width: Math.max(SMALLEST_REUSED_CARD.width, Math.round(width * REUSED_SCALE)),
    height: Math.max(SMALLEST_REUSED_CARD.height, Math.round((height - checksRow) * REUSED_SCALE)),
  }
}

function bundleMetrics({ width, height }: CardShape, direction: FlowDirection, hasNote: boolean): GridMetrics {
  const bottom = hasNote ? NOTE_HEIGHT : BUNDLE_PADDING
  const gaps = { colGap: COL_GAP, rowGap: ROW_GAP, lineMargin: LINE_MARGIN }
  if (direction === 'sideways') {
    return { ...gaps, nodeWidth: width, nodeHeight: height, padLeft: BUNDLE_PADDING, padRight: BUNDLE_PADDING, padTop: HEADER_HEIGHT, padBottom: bottom }
  }
  return { ...gaps, nodeWidth: height, nodeHeight: width, padLeft: HEADER_HEIGHT, padRight: bottom, padTop: BUNDLE_PADDING, padBottom: BUNDLE_PADDING }
}

function wrapColumns(items: readonly PlacedItem[]): PlacedItem[] {
  const rowCount = Math.max(0, ...items.map(({ row }) => row)) + 1
  return items.map((item) => ({
    ...item,
    col: item.col % MOST_COLUMNS,
    row: Math.floor(item.col / MOST_COLUMNS) * rowCount + item.row,
  }))
}

export function layoutReusedFlow(use: FlowUse, source: Flow, { sources, shape, direction, hasRoutes }: BundleOptions): ReusedBundle {
  const small = smallCardShape(shape)
  const nestedSize = turnSize({ width: small.width, height: NESTED_HEIGHT }, direction)
  const placed = placeOnGrid(source, 0, (nested) => {
    const nestedSource = sources.find(({ id }) => id === nested.flow)
    return nestedSource && { source: nestedSource, size: nestedSize }
  })
  const isWrapped = direction === 'sideways' && placed.some(({ col }) => col >= MOST_COLUMNS)
  const items = isWrapped ? wrapColumns(placed) : placed
  const edges = connectItems(listFlowEdges(source, NO_CHANGES), items)
  const grid: Grid = {
    flows: [source],
    items,
    edges,
    metrics: bundleMetrics(small, direction, use.subtitle !== undefined),
    direction,
    hasRoutes,
    isReadInRows: isWrapped,
  }
  const drawing = drawGrid(grid, createBoardPlanner(grid)(edges.map(() => NO_LABEL)))
  const frame = drawing.lanes[0] ?? { x: 0, y: 0, width: 0, height: 0 }
  const width = Math.max(frame.width, BUNDLE_MIN_WIDTH)
  const [left, top] = [frame.x - (width - frame.width) / 2, frame.y]
  const entries = new Set(listEntryCards(use, source))
  const inside = (index: number): Rect => {
    const { x, y, ...size } = drawing.items[index] ?? frame
    return { x: x - left, y: y - top, ...size }
  }
  return {
    width,
    height: frame.height,
    cards: items.flatMap((item, index) =>
      item.kind === 'card' ? [{ card: item.card, isEntry: entries.has(item.card.id), isExit: use.exit === item.card.id, ...inside(index) }] : [],
    ),
    nested: items.flatMap((item, index) => (item.kind === 'use' ? [{ use: item.use, source: item.source, ...inside(index) }] : [])),
    lines: drawing.geometries.map(({ path, corners = [] }, index) => ({
      key: `${index}`,
      path: movePath(path, -left, -top),
      corners: corners.map(({ x, y }) => ({ x: x - left, y: y - top })),
    })),
  }
}

function movePath(path: string, dx: number, dy: number): string {
  return path.replace(/(-?[\d.e-]+) (-?[\d.e-]+)/g, (_, x: string, y: string) => `${Number(x) + dx} ${Number(y) + dy}`)
}
