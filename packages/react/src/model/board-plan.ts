import type { Card, Edge, EdgeChange, Flow, FlowUse } from '@featuremap/schema/browser'
import type { FlowDirection } from './canvas-layout'
import type { CardShape } from './card-shape'
import { ARROW_LENGTH } from './channel-gaps'
import { bandGapHeight, outerTracksWidth, planBandTracks, type EdgePlan, type LanePlace } from './edge-router'
import { isSideRoute, type EdgeRequest, type EdgeRoute, type GridCard } from './edge-routes'
import { at, createLanePlanner, type GridMetrics, type LaneGrid, type LanePlan } from './lane-plan'
import { breakDownwardLabel, fitLabel, LABEL_LINES, linesOfLabel, measureRoomyLabel, type NamedLine } from './label-text'
import type { Size } from './minimap'
import { isStoryFlowId } from './story-flow'
import { edgeKeyIn } from './versions'

const COL_GAP = 72
const ROW_GAP = 40
const STACK_GAP = 28
const LINE_MARGIN = 18
const TIGHT_GAP_SHARE = 0.8
const TIGHT_LINE_MARGIN = 12
const LANE_PAD_SIDE = 22
const PHONE_LANE_PAD_SIDE = 12
const LANE_PAD_TOP = 58
const LANE_PAD_BOTTOM = 22
const LANE_GAP = 40
export const BOARD_PADDING = 48
const BAND_WIDTH_IN_CARDS = 5.75
const ONE_LINE_BESIDE = 120

export function gridMetrics({ width, height }: CardShape, direction: FlowDirection): GridMetrics {
  if (direction === 'sideways') {
    return {
      nodeWidth: width,
      nodeHeight: height,
      colGap: COL_GAP,
      lineMargin: LINE_MARGIN,
      rowGap: ROW_GAP,
      padLeft: LANE_PAD_SIDE,
      padRight: LANE_PAD_SIDE,
      padTop: LANE_PAD_TOP,
      padBottom: LANE_PAD_BOTTOM,
    }
  }
  return {
    nodeWidth: height,
    nodeHeight: width,
    colGap: ROW_GAP,
    lineMargin: LINE_MARGIN,
    rowGap: STACK_GAP,
    padLeft: LANE_PAD_TOP,
    padRight: LANE_PAD_BOTTOM,
    padTop: LANE_PAD_SIDE,
    padBottom: LANE_PAD_SIDE,
  }
}

export function phoneMetrics(metrics: GridMetrics): GridMetrics {
  return { ...metrics, padTop: PHONE_LANE_PAD_SIDE, padBottom: PHONE_LANE_PAD_SIDE, lineMargin: TIGHT_LINE_MARGIN }
}

export function tightMetrics(metrics: GridMetrics): GridMetrics {
  return { ...metrics, colGap: metrics.colGap * TIGHT_GAP_SHARE, lineMargin: TIGHT_LINE_MARGIN }
}

export interface GridPoint {
  col: number
  row: number
}

export type CellById = ReadonlyMap<string, GridPoint>

export const GRID_START: GridPoint = { col: 0, row: 0 }

export const cellOf = ({ col, row }: GridPoint) => `${col}:${row}`

function assignGridPositions(cards: readonly Card[], occupied: Set<string>): Map<string, GridPoint> {
  const result = new Map<string, GridPoint>()
  let nextFallbackCol = 0

  for (const card of cards) {
    if (card.position) {
      const key = cellOf(card.position)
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

function reserveUseCells({ cards, uses = [] }: Flow, occupied: Set<string>): Map<string, GridPoint> {
  const cardCells = new Set(cards.flatMap(({ position }) => (position ? [cellOf(position)] : [])))
  const reserved = new Map<string, GridPoint>()
  for (const { id, position } of uses) {
    if (!position || cardCells.has(cellOf(position)) || occupied.has(cellOf(position))) continue
    occupied.add(cellOf(position))
    reserved.set(id, position)
  }
  return reserved
}

function placeUnderLinkedCard(useId: string, { edges }: Flow, positions: ReadonlyMap<string, GridPoint>, occupied: Set<string>): GridPoint {
  const above = edges.flatMap(({ from, to }) => (to === useId ? (positions.get(from) ?? []) : []))[0]
  const cell = above ? { col: above.col, row: above.row + 1 } : { col: Math.max(-1, ...[...positions.values()].map(({ col }) => col)) + 1, row: 0 }
  while (occupied.has(cellOf(cell))) {
    if (above) cell.row += 1
    else cell.col += 1
  }
  occupied.add(cellOf(cell))
  return cell
}

interface FlowEdge extends NamedLine {
  flowId: string
}

export function listFlowEdges(flow: Flow, edgeChangesByKey: ReadonlyMap<string, EdgeChange>): FlowEdge[] {
  const keyOf = (edge: Edge) => edgeKeyIn(flow.id, edge)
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

export interface PlacedCard extends GridCard {
  kind: 'card'
  flow: Flow
  card: Card
}

export interface PlacedUse extends GridCard {
  kind: 'use'
  flow: Flow
  use: FlowUse
  source: Flow
  size: Size
}

export type PlacedItem = PlacedCard | PlacedUse

export interface RoutableEdge extends FlowEdge {
  from: PlacedItem
  to: PlacedItem
}

type MeasureUse = (use: FlowUse) => Pick<PlacedUse, 'source' | 'size'> | undefined

const gridId = (flowId: string, id: string) => `${flowId}\u0000${id}`

export function assignCells(flow: Flow, isPlaced: (use: FlowUse) => boolean): Map<string, GridPoint> {
  const occupied = new Set<string>()
  const reserved = reserveUseCells(flow, occupied)
  const positions = new Map([...reserved, ...assignGridPositions(flow.cards, occupied)])
  for (const use of (flow.uses ?? []).filter(isPlaced)) {
    positions.set(use.id, reserved.get(use.id) ?? placeUnderLinkedCard(use.id, flow, positions, occupied))
  }
  return positions
}

export function placeOnGrid(flow: Flow, lane: number, measureUse: MeasureUse, arranged?: CellById): PlacedItem[] {
  const measured = new Map((flow.uses ?? []).map((use) => [use.id, measureUse(use)]))
  const cells = arranged ?? assignCells(flow, ({ id }) => measured.get(id) !== undefined)
  const origin = arranged ? arrangedOrigin(flow, arranged) : GRID_START
  const cellOn = (id: string): GridPoint => {
    const { col, row } = cells.get(id) ?? origin
    return { col: col - origin.col, row: row - origin.row }
  }
  const cards = flow.cards.map((card): PlacedCard => ({ kind: 'card', id: gridId(flow.id, card.id), lane, ...cellOn(card.id), flow, card }))
  const uses = (flow.uses ?? []).flatMap((use): PlacedUse[] => {
    const size = measured.get(use.id)
    return size ? [{ kind: 'use', id: gridId(flow.id, use.id), lane, ...cellOn(use.id), flow, use, ...size }] : []
  })
  return [...cards, ...uses]
}

export function arrangedOrigin({ cards, uses = [] }: Flow, arranged: CellById): GridPoint {
  const cells = [...cards, ...uses].flatMap(({ id }) => arranged.get(id) ?? [])
  return { col: Math.min(0, ...cells.map(({ col }) => col)), row: Math.min(0, ...cells.map(({ row }) => row)) }
}

export function connectItems(flowEdges: readonly FlowEdge[], items: readonly PlacedItem[]): RoutableEdge[] {
  const byGridId = new Map(items.map((item) => [item.id, item]))
  const byCardId = new Map(items.flatMap((item) => (item.kind === 'card' ? [[item.card.id, item] as const] : [])))
  return flowEdges.flatMap((flowEdge) => {
    const find = (id: string) => byGridId.get(gridId(flowEdge.flowId, id)) ?? byCardId.get(id)
    const from = find(flowEdge.edge.from)
    const to = find(flowEdge.edge.to)
    return from && to ? [{ ...flowEdge, from, to }] : []
  })
}

export interface Grid {
  flows: readonly Flow[]
  items: readonly PlacedItem[]
  edges: readonly RoutableEdge[]
  metrics: GridMetrics
  direction: FlowDirection
  hasRoutes: boolean
  isReadInRows?: boolean
  arrangedOrigins?: ReadonlyMap<number, GridPoint>
}

export interface LabelSpace extends Size {
  lines: readonly string[]
  arrowLength: number
}

export interface Board {
  labels: readonly LabelSpace[]
  plan: EdgePlan
  places: readonly LanePlace[]
  bandTops: readonly number[]
  bandBottoms: readonly number[]
  height: number
  content: Size
}

export const NO_LABEL: LabelSpace = { lines: [], width: 0, height: 0, arrowLength: ARROW_LENGTH }

export function turnSize<T extends Size>({ width, height }: T, direction: FlowDirection): Size {
  return direction === 'downward' ? { width: height, height: width } : { width, height }
}

function chooseBands(lanes: readonly LanePlan[], { metrics, direction }: Grid): number[] {
  const widths = lanes.map(({ columns }) => columns.width)
  const maxRight = Math.max(BAND_WIDTH_IN_CARDS * metrics.nodeWidth, ...widths) + BOARD_PADDING
  let x = BOARD_PADDING
  let band = 0
  return widths.map((width) => {
    if (direction === 'sideways' && x > BOARD_PADDING && x + width > maxRight) {
      x = BOARD_PADDING
      band += 1
    }
    x += width + LANE_GAP
    return band
  })
}

function packLanes({ lanes, routes }: Pick<EdgePlan, 'lanes' | 'routes'>, bands: readonly number[]): LanePlace[] {
  const nextX = new Map<number, number>()
  const packed = bands.map((band, lane): LanePlace => {
    const x = nextX.get(band) ?? BOARD_PADDING
    nextX.set(band, x + at(lanes, lane).columns.width + LANE_GAP)
    return { x, band }
  })
  const outerShift = Math.max(0, outerTracksWidth(routes, packed) - BOARD_PADDING)
  return packed.map((place) => ({ ...place, x: place.x + outerShift }))
}

interface LaneToPlan {
  grid: LaneGrid
  edgeIndexes: number[]
  plan: (requests: readonly EdgeRequest[]) => LanePlan
}

function prepareLanes({ flows, items, edges, metrics, hasRoutes, arrangedOrigins }: Grid): LaneToPlan[] {
  const cardsByLane = flows.map((): PlacedItem[] => [])
  for (const item of items) cardsByLane[item.lane]?.push(item)
  const edgesByLane = flows.map((): number[] => [])
  for (const [index, { from, to }] of hasRoutes ? edges.entries() : []) {
    for (const lane of new Set([from.lane, to.lane])) edgesByLane[lane]?.push(index)
  }
  return cardsByLane.map((cards, lane) => {
    const grid = {
      cols: Math.max(0, ...cards.map(({ col }) => col)) + 1,
      rows: Math.max(0, ...cards.map(({ row }) => row)) + 1,
      isEven: arrangedOrigins?.has(lane) ?? false,
    }
    return { grid, edgeIndexes: edgesByLane[lane] ?? [], plan: createLanePlanner({ lane, grid, cards, metrics }) }
  })
}

export type BoardPlanner = (labels: readonly LabelSpace[], sameBands?: readonly number[]) => Board

export function createBoardPlanner(grid: Grid): BoardPlanner {
  const { edges, metrics, direction, isReadInRows = false } = grid
  const prepared = prepareLanes(grid)
  const isStoryStep = edges.map(({ flowId }) => isReadInRows || isStoryFlowId(flowId))
  const requestOf = ({ from, to }: RoutableEdge, index: number, { arrowLength, ...size }: LabelSpace): EdgeRequest => {
    const { width, height } = turnSize(size, direction)
    return { from, to, labelWidth: width, labelBreadth: height, arrowLength, isStoryStep: isStoryStep[index] }
  }

  return (labels, sameBands) => {
    const requests = edges.map((edge, index) => requestOf(edge, index, labels[index] ?? NO_LABEL))
    const routes: EdgeRoute[] = []
    const lanes = prepared.map(({ edgeIndexes, plan }, lane) => {
      const planned = plan(edgeIndexes.map((index) => at(requests, index)))
      edgeIndexes.forEach((edgeIndex, index) => {
        if (at(requests, edgeIndex).to.lane === lane) routes[edgeIndex] = at(planned.routes, index)
      })
      return planned
    })
    const places = packLanes({ lanes, routes }, sameBands ?? chooseBands(lanes, grid))
    const bandTracks = planBandTracks(lanes, routes, places)
    const bandTops: number[] = []
    const bandBottoms: number[] = []
    let height = BOARD_PADDING
    bandTracks.forEach((tracks, band) => {
      const tallest = Math.max(...places.map((place, lane) => (place.band === band ? metrics.padTop + at(lanes, lane).rows.height : 0)))
      bandTops.push(height)
      bandBottoms.push(height + tallest)
      height += tallest + bandGapHeight(tracks, band === bandTracks.length - 1 ? BOARD_PADDING : LANE_GAP)
    })
    const rights = places.map(({ x }, lane) => x + at(lanes, lane).columns.width)
    const content = {
      width: Math.max(...rights) - Math.min(...places.map(({ x }) => x)),
      height: (bandBottoms.at(-1) ?? BOARD_PADDING) - BOARD_PADDING,
    }
    return { labels, plan: { metrics, lanes, routes, bandTracks }, places, bandTops, bandBottoms, height, content }
  }
}

export function planRoomyBoard(grid: Grid, maxLines: number): Board {
  const { edges, direction } = grid
  const planBoard = createBoardPlanner(grid)
  const spaceFor = (lines: readonly string[]): LabelSpace => ({ lines, ...measureRoomyLabel(lines), arrowLength: ARROW_LENGTH })
  const shortLabels = edges.map((edge) => spaceFor(linesOfLabel(edge, maxLines)))
  if (direction === 'sideways' || !grid.hasRoutes) return planBoard(shortLabels)
  const { lanes, routes } = planBoard(shortLabels).plan
  const isKeepingShort = maxLines === LABEL_LINES
  const labels = edges.map((edge, index) => {
    const route = routes[index]
    if (route && isSideRoute(route)) {
      const { widestLabel } = at(lanes, route.request.to.lane).slots.entrySlot(route)
      return spaceFor(isKeepingShort ? breakDownwardLabel(edge, widestLabel) : fitLabel(edge, widestLabel, maxLines))
    }
    if (!isKeepingShort) return shortLabels[index] ?? NO_LABEL
    const oneLine = spaceFor(linesOfLabel(edge, 1))
    return oneLine.width <= ONE_LINE_BESIDE ? oneLine : spaceFor(linesOfLabel(edge, maxLines))
  })
  return planBoard(labels)
}
