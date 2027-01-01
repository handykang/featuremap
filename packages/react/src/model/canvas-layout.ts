import type { Card, EdgeChange, Flow, FlowUse } from '@featuremap/schema/browser'
import { drawGrid } from './board-drawing'
import {
  arrangedOrigin,
  connectItems,
  createBoardPlanner,
  GRID_START,
  gridMetrics,
  listFlowEdges,
  placeOnGrid,
  planRoomyBoard,
  turnSize,
  type Board,
  type CellById,
  type Grid,
} from './board-plan'
import { WIDE_CARD, type CardShape } from './card-shape'
import { placeLabels, type LabelSide } from './label-room'
import type { LaneCells } from './lane-cells'
import { LABEL_LINES, measureLabel, textWidth, TIGHT_LABEL_LINES } from './label-text'
import type { Rect, Size } from './minimap'
import { giveNamesRoom } from './name-room'
import { layoutReusedFlow, type ReusedBundle } from './reused-flow'
import { cardKey, edgeKeyIn } from './versions'

export type EdgeStyle = 'orthogonal' | 'curved'

export type FlowDirection = 'sideways' | 'downward'

const FLOW_NAME_SCALE = 2.4
const FLOW_NAME_HEIGHT = 44
const FLOW_NAME_FRAME = 18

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

export interface PositionedUse extends ReusedBundle, Rect {
  key: string
  flowId: string
  use: FlowUse
  source: Flow
  col: number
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
  labelSide: LabelSide
  labelRoom: number
  diffType?: EdgeChange['type']
}

export interface CanvasLayout {
  width: number
  height: number
  lanes: PositionedLane[]
  nodes: PositionedCard[]
  uses: PositionedUse[]
  edges: PositionedEdge[]
  cells: LaneCells[]
}

const NOTHING_ARRANGED: ReadonlyMap<string, CellById> = new Map()
const EMPTY_LAYOUT: CanvasLayout = { width: 960, height: 540, lanes: [], nodes: [], uses: [], edges: [], cells: [] }

export interface CanvasContent {
  flows: Flow[]
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>
  edgeStyle: EdgeStyle
  shape: CardShape
  direction: FlowDirection
  area?: Size
  sources: readonly Flow[]
  arranged: ReadonlyMap<string, CellById>
}

interface SizedGrid {
  grid: Grid
  bundles: ReadonlyMap<string, ReusedBundle>
}

export interface CanvasPlan {
  content: CanvasContent
  board: Board
  sized: SizedGrid
  nameScale: number | undefined
}

export function computeCanvasLayout(
  flows: Flow[],
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>,
  edgeStyle: EdgeStyle = 'orthogonal',
  shape: CardShape = WIDE_CARD,
  direction: FlowDirection = 'sideways',
  area?: Size,
  sources: readonly Flow[] = flows,
  arranged: ReadonlyMap<string, CellById> = NOTHING_ARRANGED,
): CanvasLayout {
  return drawCanvas(planCanvas({ flows, edgeChangesByKey, edgeStyle, shape, direction, area, sources, arranged }))
}

function sizeGrid({ flows, edgeChangesByKey, edgeStyle, direction, sources, arranged }: CanvasContent, shape: CardShape): SizedGrid {
  const hasRoutes = edgeStyle !== 'curved'
  const bundles = new Map<string, ReusedBundle>()
  const items = flows.flatMap((flow, lane) => {
    const measureUse = (use: FlowUse) => {
      const source = sources.find(({ id }) => id === use.flow)
      if (!source) return undefined
      const bundle = layoutReusedFlow(use, source, { sources, shape, direction, hasRoutes })
      bundles.set(cardKey(flow.id, use.id), bundle)
      return { source, size: turnSize(bundle, direction) }
    }
    return placeOnGrid(flow, lane, measureUse, arranged.get(flow.id))
  })
  const flowEdges = flows.flatMap((flow) => listFlowEdges(flow, edgeChangesByKey))
  const grid: Grid = {
    flows,
    items,
    edges: connectItems(flowEdges, items),
    metrics: gridMetrics(shape, direction),
    direction,
    hasRoutes,
    arrangedOrigins: new Map(
      flows.flatMap((flow, lane) => {
        const cells = arranged.get(flow.id)
        return cells ? [[lane, arrangedOrigin(flow, cells)] as const] : []
      }),
    ),
  }
  return { grid, bundles }
}

export function planCanvas(content: CanvasContent): CanvasPlan | null {
  const { flows, shape, direction, area } = content
  if (flows.length === 0) return null
  const sized = sizeGrid(content, shape)
  const { grid } = sized
  const roomy = planRoomyBoard(grid, LABEL_LINES)
  const usual = direction === 'downward' ? planRoomyBoard(grid, TIGHT_LABEL_LINES) : roomy
  if (!area || !grid.hasRoutes) return { content, sized, board: roomy, nameScale: undefined }
  const { board, scale } = giveNamesRoom(grid, { roomy, usual, area, countNames })
  return { content, sized, board, nameScale: scale }
}

export function drawCanvas(plan: CanvasPlan | null, shape?: CardShape): CanvasLayout {
  if (!plan) return EMPTY_LAYOUT
  const { content, nameScale } = plan
  const isPlannedSize = !shape || (shape.width === content.shape.width && shape.height === content.shape.height)
  const { sized, board } = isPlannedSize ? plan : resizeBoard(plan, shape)
  return drawBoard(sized.grid, board, sized.bundles, nameScale)
}

function resizeBoard({ content, board }: CanvasPlan, shape: CardShape): Pick<CanvasPlan, 'sized' | 'board'> {
  const { grid, bundles } = sizeGrid(content, shape)
  const { nodeWidth, nodeHeight } = grid.metrics
  const resized = { ...grid, metrics: { ...board.plan.metrics, nodeWidth, nodeHeight } }
  return {
    sized: { grid: resized, bundles },
    board: createBoardPlanner(resized)(
      board.labels,
      board.places.map(({ band }) => band),
    ),
  }
}

const NO_BUNDLES: ReadonlyMap<string, ReusedBundle> = new Map()

function countNames(grid: Grid, board: Board, scale: number): number {
  return drawBoard(grid, board, NO_BUNDLES, scale).edges.filter(({ label, labelRoom }) => label && labelRoom >= scale).length
}

function drawBoard(grid: Grid, board: Board, bundles: ReadonlyMap<string, ReusedBundle>, wantedScale?: number): CanvasLayout {
  const { flows, items, edges, direction, arrangedOrigins } = grid
  const { labels, plan } = board
  const drawing = drawGrid(grid, board)
  const lanes = flows.map(
    (flow, lane): PositionedLane => ({
      flowId: flow.id,
      title: flow.title,
      ...(flow.group !== undefined ? { group: flow.group } : {}),
      ...(flow.starts !== undefined ? { starts: flow.starts } : {}),
      ...drawing.lanes[lane]!,
    }),
  )
  const placed = placeLabels(
    drawing.geometries.map(({ labelX, labelY, corners = [] }, index) => ({
      label: { x: labelX, y: labelY },
      size: measureLabel(labels[index]?.lines ?? []),
      corners,
    })),
    { areas: [...drawing.items, ...lanes.map(flowNameArea)], frames: drawing.lanes, wantedScale },
  )
  return {
    width: drawing.width,
    height: drawing.height,
    lanes,
    cells: flows.map(({ id }, lane) => ({
      flowId: id,
      origin: arrangedOrigins?.get(lane) ?? GRID_START,
      ...drawing.axes[lane]!,
      isDownward: direction === 'downward',
      isStaggered: plan.lanes[lane]?.rows.isStaggered ?? false,
    })),
    nodes: items.flatMap((item, index) =>
      item.kind === 'card'
        ? [{ flowId: item.flow.id, flowTitle: item.flow.title, card: item.card, col: item.col, ...drawing.items[index]! }]
        : [],
    ),
    uses: items.flatMap((item, index) => {
      if (item.kind !== 'use') return []
      const key = cardKey(item.flow.id, item.use.id)
      const bundle = bundles.get(key)
      return bundle ? [{ ...bundle, key, flowId: item.flow.id, use: item.use, source: item.source, col: item.col, ...drawing.items[index]! }] : []
    }),
    edges: drawing.geometries.flatMap(({ path, labelX, labelY }, index): PositionedEdge[] => {
      const routed = edges[index]
      if (!routed) return []
      const { flowId, edge, diffType } = routed
      const { x, y, side, room } = placed[index] ?? { x: labelX, y: labelY, side: 'on', room: Infinity }
      return [
        {
          key: edgeKeyIn(flowId, edge),
          flowId,
          from: edge.from,
          to: edge.to,
          ...(edge.label !== undefined ? { label: edge.label } : {}),
          ...(labels[index]?.lines.length ? { labelLines: labels[index].lines } : {}),
          path,
          labelX: x,
          labelY: y,
          labelSide: side,
          labelRoom: room,
          ...(diffType ? { diffType } : {}),
        },
      ]
    }),
  }
}

function flowNameArea({ x, y, title, group }: PositionedLane): Rect {
  const length = Math.ceil(textWidth(group ? `${group} · ${title}` : title) * FLOW_NAME_SCALE) + FLOW_NAME_FRAME
  return { x, y, width: length, height: FLOW_NAME_HEIGHT }
}
