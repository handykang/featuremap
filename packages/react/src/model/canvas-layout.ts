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
import type { GridCard } from './edge-routes'
import { isStoryFlowId } from './story-flow'
import { edgeDiffKey } from './versions'

export type EdgeStyle = 'orthogonal' | 'curved'

export const CANVAS_NODE_WIDTH = 264
export const CANVAS_NODE_HEIGHT = 188
export const CANVAS_NODE_HEIGHT_WITH_CHECKS = 208
const COL_GAP = 136
const ROW_GAP = 64
const LANE_PAD_X = 28
const LANE_PAD_TOP = 48
const LANE_PAD_BOTTOM = 28
const LANE_GAP = 40
const BOARD_PADDING = 48
const MIN_BAND_WIDTH = 1520
const LABEL_PADDING = 18
const LATIN_CHAR_WIDTH = 6.3
const WIDE_CHAR_WIDTH = 10
const FIRST_WIDE_CHAR = '\u1100'

const GRID_METRICS: Omit<GridMetrics, 'nodeHeight'> = {
  nodeWidth: CANVAS_NODE_WIDTH,
  colGap: COL_GAP,
  rowGap: ROW_GAP,
  padLeft: LANE_PAD_X,
  padRight: LANE_PAD_X,
  padBottom: LANE_PAD_BOTTOM,
}

export interface PositionedCard {
  flowId: string
  flowTitle: string
  card: Card
  x: number
  y: number
  width: number
  height: number
}

export interface PositionedLane {
  flowId: string
  title: string
  group?: string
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
  path: string
  labelX: number
  labelY: number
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

function estimateLabelWidth({ edge, diffType }: FlowEdge): number {
  if (!edge.label) return 0
  const text = diffType === 'added' ? `+ ${edge.label}` : edge.label
  const textWidth = [...text].reduce(
    (sum, char) => sum + (char >= FIRST_WIDE_CHAR ? WIDE_CHAR_WIDTH : LATIN_CHAR_WIDTH),
    0,
  )
  return Math.ceil(textWidth) + LABEL_PADDING
}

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

function packLanes(columns: ColumnPlan, laneCount: number): LanePlace[] {
  const widths = Array.from({ length: laneCount }, (_, lane) => columns.laneWidth(lane))
  const maxRight = Math.max(MIN_BAND_WIDTH, ...widths) + BOARD_PADDING
  const places: LanePlace[] = []
  let x = BOARD_PADDING
  let band = 0
  for (const width of widths) {
    if (x > BOARD_PADDING && x + width > maxRight) {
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
  nodeHeight = CANVAS_NODE_HEIGHT,
): CanvasLayout {
  if (flows.length === 0) {
    return { width: 960, height: 540, lanes: [], nodes: [], edges: [] }
  }

  const cards = flows.flatMap(placeOnGrid)
  const flowEdges = flows.flatMap((flow) => listFlowEdges(flow, edgeChangesByKey))
  const edges = connectCards(flowEdges, cards)
  const plan: EdgePlanInput = {
    metrics: { ...GRID_METRICS, nodeHeight },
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
        : edges.map((edge) => ({
            from: edge.from,
            to: edge.to,
            labelWidth: estimateLabelWidth(edge),
            isStoryStep: isStoryFlowId(edge.flowId),
          })),
  }

  const columns = planColumns(plan)
  const packed = packLanes(columns, flows.length)
  const outerShift = Math.max(0, outerTracksWidth(columns, packed) - BOARD_PADDING)
  const places = packed.map((place) => ({ ...place, x: place.x + outerShift }))
  const rows = planRows(plan, columns, places)
  const laneHeight = (lane: number) => LANE_PAD_TOP + rows.rowsHeight(lane)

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
        x: (lanes[lane]?.x ?? 0) + columns.colX(lane, col),
        y: (lanes[lane]?.y ?? 0) + LANE_PAD_TOP + rows.rowY(lane, row),
        width: CANVAS_NODE_WIDTH,
        height: nodeHeight,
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
          lanes: places.map((place, lane) => ({ ...place, y: (lanes[lane]?.y ?? 0) + LANE_PAD_TOP })),
          bandBottoms,
        })

  return {
    width: Math.max(...lanes.map((lane) => lane.x + lane.width)) + BOARD_PADDING,
    height,
    lanes,
    nodes: [...nodeByGridId.values()],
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
          ...geometry,
          ...(diffType ? { diffType } : {}),
        },
      ]
    }),
  }
}
