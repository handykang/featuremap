import type { Card, Edge, EdgeChange, Flow } from '@featuremap/schema/browser'
import { curveBetween, type EdgeGeometry } from './edge-curve'
import {
  bandGapHeight,
  outerTracksWidth,
  planColumns,
  planRows,
  traceEdges,
  type ColumnPlan,
  type EdgePlanInput,
  type GridMetrics,
  type LanePlace,
} from './edge-router'
import { isSideRoute, type GridCard } from './edge-routes'
import { findLabelRooms, moveToRoomiestPlaces } from './label-room'
import type { Rect } from './minimap'
import { WIDE_CARD, type CardShape } from './card-shape'
import { isStoryFlowId } from './story-flow'
import { edgeDiffKey } from './versions'

export type EdgeStyle = 'orthogonal' | 'curved'

export type FlowDirection = 'sideways' | 'downward'

export const LABEL_LINE_HEIGHT = 16
const COL_GAP = 72
const ROW_GAP = 40
const STACK_GAP = 28
const LANE_PAD_SIDE = 22
const LANE_PAD_TOP = 58
const LANE_PAD_BOTTOM = 22
const LANE_GAP = 40
const BOARD_PADDING = 48
const BAND_WIDTH_IN_CARDS = 5.75
const LABEL_PADDING_X = 18
const LABEL_PADDING_Y = 8
const ROOMY_LABEL_SCALE: Record<FlowDirection, number> = { sideways: 2, downward: 2.5 }
const ROOMY_DROP_LABEL_SCALE = 2
const LABEL_LINES = 2
const ONE_LINE_BELOW = 200
const ONE_LINE_BESIDE = 120
const FLOW_NAME_SCALE = 2.4
const FLOW_NAME_HEIGHT = 44
const LATIN_CHAR_WIDTH = 7.4
const WIDE_CHAR_WIDTH = 12
const FIRST_WIDE_CHAR = '\u1100'

function gridMetrics({ width, height }: CardShape, direction: FlowDirection): GridMetrics {
  if (direction === 'sideways') {
    return {
      nodeWidth: width,
      nodeHeight: height,
      colGap: COL_GAP,
      rowGap: ROW_GAP,
      padLeft: LANE_PAD_SIDE,
      padRight: LANE_PAD_SIDE,
      padBottom: LANE_PAD_BOTTOM,
    }
  }
  return {
    nodeWidth: height,
    nodeHeight: width,
    colGap: ROW_GAP,
    rowGap: STACK_GAP,
    padLeft: LANE_PAD_TOP,
    padRight: LANE_PAD_BOTTOM,
    padBottom: LANE_PAD_SIDE,
  }
}

export interface PositionedCard {
  flowId: string
  flowTitle: string
  card: Card
  col: number
  x: number
  y: number
  width: number
  height: number
}

export interface PositionedLane {
  flowId: string
  title: string
  group?: string
  starts?: readonly string[]
  x: number
  y: number
  width: number
  height: number
}

export interface PositionedEdge {
  key: string
  flowId: string
  from: string
  to: string
  label?: string
  labelLines?: readonly string[]
  path: string
  labelX: number
  labelY: number
  labelRoom: number
  diffType?: EdgeChange['type']
}

export interface CanvasLayout {
  width: number
  height: number
  lanes: PositionedLane[]
  nodes: PositionedCard[]
  edges: PositionedEdge[]
}

interface GridPoint {
  col: number
  row: number
}

function assignGridPositions(cards: Card[]): Map<string, GridPoint> {
  const result = new Map<string, GridPoint>()
  const occupied = new Set<string>()
  let nextFallbackCol = 0

  for (const card of cards) {
    if (card.position) {
      const key = `${card.position.col}:${card.position.row}`
      if (!occupied.has(key)) {
        occupied.add(key)
        result.set(card.id, card.position)
        nextFallbackCol = Math.max(nextFallbackCol, card.position.col + 1)
        continue
      }
    }
    let col = nextFallbackCol
    while (occupied.has(`${col}:0`)) col += 1
    occupied.add(`${col}:0`)
    result.set(card.id, { col, row: 0 })
    nextFallbackCol = col + 1
  }
  return result
}

interface FlowEdge {
  flowId: string
  edge: Edge
  diffType?: EdgeChange['type']
}

function listFlowEdges(flow: Flow, edgeChangesByKey: ReadonlyMap<string, EdgeChange>): FlowEdge[] {
  const keyOf = (edge: Edge) => edgeDiffKey(flow.id, edge.from, edge.to, edge.label)
  const present = flow.edges.map((edge): FlowEdge => {
    const change = edgeChangesByKey.get(keyOf(edge))
    return { flowId: flow.id, edge, ...(change ? { diffType: change.type } : {}) }
  })
  const presentKeys = new Set(flow.edges.map(keyOf))
  const removed = [...edgeChangesByKey].flatMap(([key, change]): FlowEdge[] =>
    key.startsWith(`${flow.id}\u0000`) && change.type === 'removed' && change.before && !presentKeys.has(key)
      ? [{ flowId: flow.id, edge: change.before, diffType: 'removed' }]
      : [],
  )
  return [...present, ...removed]
}

function textWidth(text: string): number {
  return [...text].reduce((sum, char) => sum + (char >= FIRST_WIDE_CHAR ? WIDE_CHAR_WIDTH : LATIN_CHAR_WIDTH), 0)
}

export function breakLabel(text: string, maxLines: number): string[] {
  const words = text.split(' ').filter(Boolean)
  if (words.length < 2) return text ? [text] : []
  const packInto = (width: number) =>
    words.reduce<string[]>((lines, word) => {
      const last = lines.at(-1)
      const joined = last === undefined ? word : `${last} ${word}`
      if (last !== undefined && textWidth(joined) <= width) return [...lines.slice(0, -1), joined]
      return [...lines, word]
    }, [])
  const widths = words.flatMap((_, start) =>
    words.slice(start).map((__, length) => textWidth(words.slice(start, start + length + 1).join(' '))),
  )
  for (const width of widths.sort((a, b) => a - b)) {
    const lines = packInto(width)
    if (lines.length <= maxLines && lines.every((line) => textWidth(line) <= width)) return lines
  }
  return [text]
}

function linesOfLabel({ edge, diffType }: FlowEdge, maxLines: number): readonly string[] {
  const lines = breakLabel(edge.label ?? '', maxLines)
  return diffType === 'added' ? lines.map((line, index) => (index === 0 ? `+ ${line}` : line)) : lines
}

function measureLabel(lines: readonly string[]): { width: number; height: number } {
  if (lines.length === 0) return { width: 0, height: 0 }
  return {
    width: Math.ceil(Math.max(...lines.map((line) => textWidth(line)))) + LABEL_PADDING_X,
    height: lines.length * LABEL_LINE_HEIGHT + LABEL_PADDING_Y,
  }
}

function fitLabel(edge: FlowEdge, widest: number, maxLines: number): readonly string[] {
  const lines = linesOfLabel(edge, maxLines)
  const wordCount = (edge.edge.label ?? '').split(' ').length
  return measureLabel(lines).width <= widest || maxLines >= wordCount ? lines : fitLabel(edge, widest, maxLines + 1)
}

function breakDownwardLabel(edge: FlowEdge, widest: number): readonly string[] {
  const oneLine = linesOfLabel(edge, 1)
  if (measureLabel(oneLine).width <= Math.min(widest, ONE_LINE_BELOW)) return oneLine
  return fitLabel(edge, widest, LABEL_LINES)
}

const swapPairs = (path: string) => path.replace(/(-?[\d.e-]+) (-?[\d.e-]+)/g, '$2 $1')

interface PlacedCard extends GridCard {
  flow: Flow
  card: Card
}

interface RoutableEdge extends FlowEdge {
  from: PlacedCard
  to: PlacedCard
}

function placeOnGrid(flow: Flow, lane: number): PlacedCard[] {
  const positions = assignGridPositions(flow.cards)
  return flow.cards.map((card) => {
    const { col, row } = positions.get(card.id) ?? { col: 0, row: 0 }
    return { id: `${flow.id}\u0000${card.id}`, lane, col, row, flow, card }
  })
}

function connectCards(flowEdges: readonly FlowEdge[], cards: readonly PlacedCard[]): RoutableEdge[] {
  const byGridId = new Map(cards.map((card) => [card.id, card]))
  const byCardId = new Map(cards.map((card) => [card.card.id, card]))
  return flowEdges.flatMap((flowEdge) => {
    const find = (cardId: string) => byGridId.get(`${flowEdge.flowId}\u0000${cardId}`) ?? byCardId.get(cardId)
    const from = find(flowEdge.edge.from)
    const to = find(flowEdge.edge.to)
    return from && to ? [{ ...flowEdge, from, to }] : []
  })
}

function packLanes(columns: ColumnPlan, laneCount: number, { nodeWidth }: GridMetrics, direction: FlowDirection): LanePlace[] {
  const widths = Array.from({ length: laneCount }, (_, lane) => columns.laneWidth(lane))
  const maxRight = Math.max(BAND_WIDTH_IN_CARDS * nodeWidth, ...widths) + BOARD_PADDING
  const places: LanePlace[] = []
  let x = BOARD_PADDING
  let band = 0
  for (const width of widths) {
    if (direction === 'sideways' && x > BOARD_PADDING && x + width > maxRight) {
      x = BOARD_PADDING
      band += 1
    }
    places.push({ x, band })
    x += width + LANE_GAP
  }
  return places
}

export function computeCanvasLayout(
  flows: Flow[],
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>,
  edgeStyle: EdgeStyle = 'orthogonal',
  shape: CardShape = WIDE_CARD,
  direction: FlowDirection = 'sideways',
): CanvasLayout {
  if (flows.length === 0) {
    return { width: 960, height: 540, lanes: [], nodes: [], edges: [] }
  }

  const isDownward = direction === 'downward'
  const cards = flows.flatMap(placeOnGrid)
  const flowEdges = flows.flatMap((flow) => listFlowEdges(flow, edgeChangesByKey))
  const edges = connectCards(flowEdges, cards)
  const metrics = gridMetrics(shape, direction)
  const rowsPadTop = isDownward ? LANE_PAD_SIDE : LANE_PAD_TOP
  const planWith = (labels: ReadonlyArray<readonly string[]>): EdgePlanInput => ({
    metrics,
    labelScale: ROOMY_LABEL_SCALE[direction],
    dropLabelScale: ROOMY_DROP_LABEL_SCALE,
    lanes: flows.map((_, lane) => {
      const own = cards.filter((card) => card.lane === lane)
      return {
        cols: Math.max(0, ...own.map(({ col }) => col)) + 1,
        rows: Math.max(0, ...own.map(({ row }) => row)) + 1,
      }
    }),
    cards,
    edges:
      edgeStyle === 'curved'
        ? []
        : edges.map((edge, index) => {
            const { width, height } = measureLabel(labels[index] ?? [])
            return {
              from: edge.from,
              to: edge.to,
              labelWidth: isDownward ? height : width,
              labelBreadth: isDownward ? width : height,
              isStoryStep: isStoryFlowId(edge.flowId),
            }
          }),
  })

  const shortLabels = edges.map((edge) => linesOfLabel(edge, LABEL_LINES))
  const firstPlan = planWith(shortLabels)
  const firstColumns = planColumns(firstPlan)
  const labels = isDownward
    ? edges.map((edge, index) => {
        const route = firstColumns.routes[index]
        if (route && isSideRoute(route)) return breakDownwardLabel(edge, firstColumns.slots.entrySlot(route).widestLabel)
        return measureLabel(linesOfLabel(edge, 1)).width <= ONE_LINE_BESIDE ? linesOfLabel(edge, 1) : linesOfLabel(edge, LABEL_LINES)
      })
    : shortLabels
  const plan = isDownward ? planWith(labels) : firstPlan
  const columns = isDownward ? planColumns(plan) : firstColumns
  const packed = packLanes(columns, flows.length, metrics, direction)
  const outerShift = Math.max(0, outerTracksWidth(columns, packed) - BOARD_PADDING)
  const places = packed.map((place) => ({ ...place, x: place.x + outerShift }))
  const rows = planRows(plan, columns, places)
  const laneHeight = (lane: number) => rowsPadTop + rows.rowsHeight(lane)

  const lastBand = places.at(-1)?.band ?? 0
  const bandTops: number[] = []
  const bandBottoms: number[] = []
  let height = BOARD_PADDING
  for (let band = 0; band <= lastBand; band += 1) {
    const tallest = Math.max(...places.map((place, lane) => (place.band === band ? laneHeight(lane) : 0)))
    bandTops.push(height)
    bandBottoms.push(height + tallest)
    height += tallest + bandGapHeight(rows.bandTracks(band), band === lastBand ? BOARD_PADDING : LANE_GAP)
  }

  const lanes = flows.map((flow, lane): PositionedLane => {
    const { x, band } = places[lane] ?? { x: BOARD_PADDING, band: 0 }
    return {
      flowId: flow.id,
      title: flow.title,
      ...(flow.group !== undefined ? { group: flow.group } : {}),
      ...(flow.starts !== undefined ? { starts: flow.starts } : {}),
      x,
      y: bandTops[band] ?? BOARD_PADDING,
      width: columns.laneWidth(lane),
      height: laneHeight(lane),
    }
  })

  const nodeByGridId = new Map(
    cards.map(({ id, lane, col, row, flow, card }): [string, PositionedCard] => [
      id,
      {
        flowId: flow.id,
        flowTitle: flow.title,
        card,
        col,
        x: (lanes[lane]?.x ?? 0) + columns.colX(lane, col),
        y: (lanes[lane]?.y ?? 0) + rowsPadTop + rows.rowY(lane, row),
        width: metrics.nodeWidth,
        height: metrics.nodeHeight,
      },
    ]),
  )

  const geometries: EdgeGeometry[] =
    edgeStyle === 'curved'
      ? edges.flatMap(({ from, to }) => {
          const fromNode = nodeByGridId.get(from.id)
          const toNode = nodeByGridId.get(to.id)
          return fromNode && toNode ? [curveBetween(fromNode, toNode)] : []
        })
      : traceEdges(plan, columns, rows, {
          lanes: places.map((place, lane) => ({ ...place, y: (lanes[lane]?.y ?? 0) + rowsPadTop })),
          bandBottoms,
        })

  const nodes = [...nodeByGridId.values()]
  const labelAreas = [...nodes, ...lanes.map((lane) => flowNameArea(lane, isDownward))]
  const placedLabels = moveToRoomiestPlaces(
    geometries.map(({ labelX, labelY, corners = [] }, index) => {
      const { width, height } = measureLabel(labels[index] ?? [])
      return { x: labelX, y: labelY, width: isDownward ? height : width, height: isDownward ? width : height, corners }
    }),
    labelAreas,
  )
  const labelRooms = findLabelRooms(placedLabels, labelAreas)
  const layout: CanvasLayout = {
    width: Math.max(...lanes.map((lane) => lane.x + lane.width)) + BOARD_PADDING,
    height,
    lanes,
    nodes,
    edges: geometries.flatMap((geometry, index): PositionedEdge[] => {
      const routed = edges[index]
      if (!routed) return []
      const { flowId, edge, diffType } = routed
      return [
        {
          key: edgeDiffKey(flowId, edge.from, edge.to, edge.label),
          flowId,
          from: edge.from,
          to: edge.to,
          ...(edge.label !== undefined ? { label: edge.label } : {}),
          ...(labels[index]?.length ? { labelLines: labels[index] } : {}),
          path: geometry.path,
          labelX: placedLabels[index]?.x ?? geometry.labelX,
          labelY: placedLabels[index]?.y ?? geometry.labelY,
          labelRoom: labelRooms[index] ?? Infinity,
          ...(diffType ? { diffType } : {}),
        },
      ]
    }),
  }
  return isDownward ? transposeLayout(layout) : layout
}

function flowNameArea({ x, y, title, group }: PositionedLane, isDownward: boolean): Rect {
  const length = Math.ceil(textWidth(group ? `${group} · ${title}` : title) * FLOW_NAME_SCALE) + LABEL_PADDING_X
  return isDownward ? { x, y, width: FLOW_NAME_HEIGHT, height: length } : { x, y, width: length, height: FLOW_NAME_HEIGHT }
}

function transposeRect<T extends { x: number; y: number; width: number; height: number }>(rect: T): T {
  return { ...rect, x: rect.y, y: rect.x, width: rect.height, height: rect.width }
}

function transposeLayout(layout: CanvasLayout): CanvasLayout {
  return {
    width: layout.height,
    height: layout.width,
    lanes: layout.lanes.map(transposeRect),
    nodes: layout.nodes.map(transposeRect),
    edges: layout.edges.map((edge) => ({
      ...edge,
      path: swapPairs(edge.path),
      labelX: edge.labelY,
      labelY: edge.labelX,
    })),
  }
}
