import type { Card, Edge, EdgeChange, Flow } from '@featuremap/schema/browser'
import { edgeDiffKey } from './versions'

export const CANVAS_NODE_WIDTH = 264
export const CANVAS_NODE_HEIGHT = 188
const COL_GAP = 136
const ROW_GAP = 64
const LANE_PAD_X = 28
const LANE_PAD_TOP = 48
const LANE_PAD_BOTTOM = 28
const LANE_GAP = 40
const BOARD_PADDING = 48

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

function computeEdgeGeometry(from: PositionedCard, to: PositionedCard): {
  path: string
  labelX: number
  labelY: number
} {
  const dx = to.x - from.x
  const dy = to.y - from.y

  if (Math.abs(dx) >= Math.abs(dy) && dx >= 0) {
    const startX = from.x + from.width
    const startY = from.y + from.height / 2
    const endX = to.x
    const endY = to.y + to.height / 2
    const bend = Math.max(36, Math.abs(endX - startX) * 0.45)
    return {
      path: `M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`,
      labelX: (startX + endX) / 2,
      labelY: (startY + endY) / 2 - 14,
    }
  }

  if (Math.abs(dx) >= Math.abs(dy) && dx < 0) {
    const startX = from.x + from.width / 2
    const startY = from.y + from.height
    const endX = to.x + to.width / 2
    const endY = to.y + to.height
    const drop = 44
    return {
      path: `M ${startX} ${startY} C ${startX} ${startY + drop}, ${endX} ${endY + drop}, ${endX} ${endY}`,
      labelX: (startX + endX) / 2,
      labelY: Math.max(startY, endY) + drop - 10,
    }
  }

  if (dy >= 0) {
    const startX = from.x + from.width / 2
    const startY = from.y + from.height
    const endX = to.x + to.width / 2
    const endY = to.y
    const bend = Math.max(28, Math.abs(endY - startY) * 0.45)
    return {
      path: `M ${startX} ${startY} C ${startX} ${startY + bend}, ${endX} ${endY - bend}, ${endX} ${endY}`,
      labelX: (startX + endX) / 2,
      labelY: (startY + endY) / 2,
    }
  }

  const startX = from.x + from.width / 2
  const startY = from.y
  const endX = to.x + to.width / 2
  const endY = to.y + to.height
  const bend = Math.max(28, Math.abs(startY - endY) * 0.45)
  return {
    path: `M ${startX} ${startY} C ${startX} ${startY - bend}, ${endX} ${endY + bend}, ${endX} ${endY}`,
    labelX: (startX + endX) / 2,
    labelY: (startY + endY) / 2,
  }
}

function layoutFlowEdges(
  flow: Flow,
  nodeMap: ReadonlyMap<string, PositionedCard>,
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>,
): PositionedEdge[] {
  const positioned: PositionedEdge[] = []
  const pushEdge = (edge: Edge, diffType?: EdgeChange['type']) => {
    const fromNode = nodeMap.get(edge.from)
    const toNode = nodeMap.get(edge.to)
    if (!fromNode || !toNode) return
    const geometry = computeEdgeGeometry(fromNode, toNode)
    positioned.push({
      key: edgeDiffKey(flow.id, edge.from, edge.to, edge.label),
      flowId: flow.id,
      from: edge.from,
      to: edge.to,
      ...(edge.label !== undefined ? { label: edge.label } : {}),
      ...geometry,
      ...(diffType ? { diffType } : {}),
    })
  }

  for (const edge of flow.edges) {
    const change = edgeChangesByKey.get(edgeDiffKey(flow.id, edge.from, edge.to, edge.label))
    pushEdge(edge, change?.type)
  }

  for (const [key, change] of edgeChangesByKey.entries()) {
    if (key.startsWith(`${flow.id}\u0000`) && change.type === 'removed' && change.before) {
      const existsInFlow = flow.edges.some(
        (edge) =>
          edge.from === change.from &&
          edge.to === change.to &&
          (edge.label ?? '') === (change.label ?? ''),
      )
      if (!existsInFlow) {
        pushEdge(change.before, 'removed')
      }
    }
  }
  return positioned
}

export function computeCanvasLayout(
  flows: Flow[],
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>,
): CanvasLayout {
  if (flows.length === 0) {
    return { width: 960, height: 540, lanes: [], nodes: [], edges: [] }
  }

  const lanes: PositionedLane[] = []
  const nodes: PositionedCard[] = []
  const edges: PositionedEdge[] = []

  const measured = flows.map((flow) => {
    const positions = assignGridPositions(flow.cards)
    const maxCol = Math.max(0, ...[...positions.values()].map((point) => point.col))
    const maxRow = Math.max(0, ...[...positions.values()].map((point) => point.row))
    const innerWidth =
      (maxCol + 1) * CANVAS_NODE_WIDTH + Math.max(0, maxCol) * COL_GAP
    const innerHeight =
      (maxRow + 1) * CANVAS_NODE_HEIGHT + Math.max(0, maxRow) * ROW_GAP
    return {
      flow,
      positions,
      laneWidth: innerWidth + LANE_PAD_X * 2,
      laneHeight: innerHeight + LANE_PAD_TOP + LANE_PAD_BOTTOM,
    }
  })

  const maxRowWidth = Math.max(
    1520,
    ...measured.map((item) => item.laneWidth),
  )

  let cursorX = BOARD_PADDING
  let cursorY = BOARD_PADDING
  let rowHeight = 0
  let maxRight = 0

  for (const item of measured) {
    const canPackSideBySide =
      flows.length > 1 &&
      cursorX > BOARD_PADDING &&
      cursorX + item.laneWidth <= maxRowWidth + BOARD_PADDING

    if (!canPackSideBySide && cursorX > BOARD_PADDING) {
      cursorX = BOARD_PADDING
      cursorY += rowHeight + LANE_GAP
      rowHeight = 0
    }

    const laneX = cursorX
    const laneY = cursorY
    lanes.push({
      flowId: item.flow.id,
      title: item.flow.title,
      ...(item.flow.group !== undefined ? { group: item.flow.group } : {}),
      x: laneX,
      y: laneY,
      width: item.laneWidth,
      height: item.laneHeight,
    })

    const nodeMap = new Map<string, PositionedCard>()
    for (const card of item.flow.cards) {
      const point = item.positions.get(card.id) ?? { col: 0, row: 0 }
      const node: PositionedCard = {
        flowId: item.flow.id,
        flowTitle: item.flow.title,
        card,
        x: laneX + LANE_PAD_X + point.col * (CANVAS_NODE_WIDTH + COL_GAP),
        y: laneY + LANE_PAD_TOP + point.row * (CANVAS_NODE_HEIGHT + ROW_GAP),
        width: CANVAS_NODE_WIDTH,
        height: CANVAS_NODE_HEIGHT,
      }
      nodes.push(node)
      nodeMap.set(card.id, node)
    }

    edges.push(...layoutFlowEdges(item.flow, nodeMap, edgeChangesByKey))

    cursorX += item.laneWidth + LANE_GAP
    rowHeight = Math.max(rowHeight, item.laneHeight)
    maxRight = Math.max(maxRight, laneX + item.laneWidth)
  }

  return {
    width: maxRight + BOARD_PADDING,
    height: cursorY + rowHeight + BOARD_PADDING,
    lanes,
    nodes,
    edges,
  }
}
