import type { Card, EdgeChange, Flow } from '@featuremap/schema/browser'
import {
  BOARD_PADDING,
  connectCards,
  gridMetrics,
  listFlowEdges,
  placeOnGrid,
  planRoomyBoard,
  type Board,
  type Grid,
} from './board-plan'
import { WIDE_CARD, type CardShape } from './card-shape'
import { curveBetween, type EdgeGeometry } from './edge-curve'
import { traceEdges } from './edge-router'
import { placeLabels, type LabelSide } from './label-room'
import { LABEL_LINES, measureLabel, textWidth, TIGHT_LABEL_LINES } from './label-text'
import type { Rect, Size } from './minimap'
import { giveNamesRoom } from './name-room'
import type { Point } from './rounded-path'
import { edgeDiffKey } from './versions'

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
  edges: PositionedEdge[]
}

interface BoardDrawing extends Omit<CanvasLayout, 'edges'> {
  geometries: EdgeGeometry[]
}

const swapPairs = (path: string) => path.replace(/(-?[\d.e-]+) (-?[\d.e-]+)/g, '$2 $1')

export function computeCanvasLayout(
  flows: Flow[],
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>,
  edgeStyle: EdgeStyle = 'orthogonal',
  shape: CardShape = WIDE_CARD,
  direction: FlowDirection = 'sideways',
  area?: Size,
): CanvasLayout {
  if (flows.length === 0) {
    return { width: 960, height: 540, lanes: [], nodes: [], edges: [] }
  }

  const isDownward = direction === 'downward'
  const cards = flows.flatMap(placeOnGrid)
  const flowEdges = flows.flatMap((flow) => listFlowEdges(flow, edgeChangesByKey))
  const grid: Grid = {
    flows,
    cards,
    edges: connectCards(flowEdges, cards),
    metrics: gridMetrics(shape, direction),
    direction,
    hasRoutes: edgeStyle !== 'curved',
  }
  const roomy = planRoomyBoard(grid, LABEL_LINES)
  const usual = isDownward ? planRoomyBoard(grid, TIGHT_LABEL_LINES) : roomy
  const { board, scale } = area && grid.hasRoutes ? giveNamesRoom(grid, { roomy, usual, area, countNames }) : { board: roomy, scale: undefined }
  return drawBoard(grid, board, scale)
}

function countNames(grid: Grid, board: Board, scale: number): number {
  return drawBoard(grid, board, scale).edges.filter(({ label, labelRoom }) => label && labelRoom >= scale).length
}

function drawBoard(grid: Grid, board: Board, wantedScale?: number): CanvasLayout {
  const { flows, cards, edges, direction, hasRoutes } = grid
  const { labels, plan, columns, rows, places, bandTops, bandBottoms, height } = board
  const { metrics } = plan
  const isDownward = direction === 'downward'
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
      height: metrics.padTop + rows.rowsHeight(lane),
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
        y: (lanes[lane]?.y ?? 0) + metrics.padTop + rows.rowY(lane, row),
        width: metrics.nodeWidth,
        height: metrics.nodeHeight,
      },
    ]),
  )
  const geometries: EdgeGeometry[] = hasRoutes
    ? traceEdges(plan, columns, rows, {
        lanes: places.map((place, lane) => ({ ...place, y: (lanes[lane]?.y ?? 0) + metrics.padTop })),
        bandBottoms,
      })
    : edges.flatMap(({ from, to }) => {
        const fromNode = nodeByGridId.get(from.id)
        const toNode = nodeByGridId.get(to.id)
        return fromNode && toNode ? [curveBetween(fromNode, toNode)] : []
      })
  const drawing: BoardDrawing = {
    width: Math.max(...lanes.map((lane) => lane.x + lane.width)) + BOARD_PADDING,
    height,
    lanes,
    nodes: [...nodeByGridId.values()],
    geometries,
  }
  const { geometries: paths, ...onScreen } = isDownward ? turnDrawing(drawing) : drawing
  const placed = placeLabels(
    paths.map(({ labelX, labelY, corners = [] }, index) => ({
      label: { x: labelX, y: labelY },
      size: measureLabel(labels[index]?.lines ?? []),
      corners,
    })),
    { areas: [...onScreen.nodes, ...onScreen.lanes.map(flowNameArea)], frames: onScreen.lanes, wantedScale },
  )
  return {
    ...onScreen,
    edges: paths.flatMap(({ path, labelX, labelY }, index): PositionedEdge[] => {
      const routed = edges[index]
      if (!routed) return []
      const { flowId, edge, diffType } = routed
      const { x, y, side, room } = placed[index] ?? { x: labelX, y: labelY, side: 'on', room: Infinity }
      return [
        {
          key: edgeDiffKey(flowId, edge.from, edge.to, edge.label),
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

const turnPoint = ({ x, y }: Point): Point => ({ x: y, y: x })

function turnRect<T extends Rect>(rect: T): T {
  return { ...rect, x: rect.y, y: rect.x, width: rect.height, height: rect.width }
}

function turnDrawing({ width, height, lanes, nodes, geometries }: BoardDrawing): BoardDrawing {
  return {
    width: height,
    height: width,
    lanes: lanes.map(turnRect),
    nodes: nodes.map(turnRect),
    geometries: geometries.map(({ path, labelX, labelY, corners }) => ({
      path: swapPairs(path),
      labelX: labelY,
      labelY: labelX,
      ...(corners ? { corners: corners.map(turnPoint) } : {}),
    })),
  }
}
