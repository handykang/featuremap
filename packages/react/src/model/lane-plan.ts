import { labelRoom, openChannel, type ChannelGap } from './channel-gaps'
import { arrivalChannel, chooseRoutes, createCardLookup, isSideRoute, type EdgeRequest, type EdgeRoute, type GridCard, type SideRoute } from './edge-routes'
import { planSlots, type SlotPlan } from './edge-slots'
import { RunCollector, type TrackPlan } from './line-tracks'
import type { Size } from './minimap'

export interface GridMetrics {
  nodeWidth: number
  nodeHeight: number
  colGap: number
  lineMargin: number
  rowGap: number
  padLeft: number
  padRight: number
  padTop: number
  padBottom: number
}

export interface LaneGrid {
  cols: number
  rows: number
  isEven: boolean
}

export interface TracedChannel {
  gap: ChannelGap
  tracks: TrackPlan
}

interface LaneColumns {
  channels: readonly TracedChannel[]
  starts: readonly number[]
  widths: readonly number[]
  width: number
}

interface LaneRows {
  channels: readonly TracedChannel[]
  starts: readonly number[]
  heights: readonly number[]
  height: number
  isStaggered: boolean
}

export interface LanePlan {
  routes: readonly EdgeRoute[]
  slots: SlotPlan
  columns: LaneColumns
  rows: LaneRows
}

export interface LaneContent {
  lane: number
  grid: LaneGrid
  cards: readonly GridCard[]
  metrics: GridMetrics
}

type LabelRequest = Pick<EdgeRequest, 'labelWidth' | 'labelBreadth' | 'arrowLength'>

const EDGE_OF_LANE = 14
const SLOT_EDGE_MARGIN = 16
const ROW_LEVELS = 1000
const BELOW_LANE = 1e6
const ARRIVING_ORDER = 1e4

const rowLevel = (row: number, offset: number) => row * ROW_LEVELS + offset
const channelLevel = (row: number) => (row + 0.5) * ROW_LEVELS

export function sizeOnGrid({ size }: GridCard, { nodeWidth, nodeHeight }: GridMetrics): Size {
  return size ?? { width: nodeWidth, height: nodeHeight }
}

export function at<T>(items: readonly T[], index: number): T {
  const item = items[index]
  if (item === undefined) throw new RangeError(`Index ${index} is outside 0..${items.length - 1}`)
  return item
}

function emptyRoom(tracks: TrackPlan, isLaneEdge: boolean, lineMargin: number): number {
  if (tracks.count === 0) return 0
  return isLaneEdge ? EDGE_OF_LANE : lineMargin
}

function groupCards(cards: readonly GridCard[], keyOf: (card: GridCard) => number): ReadonlyMap<number, readonly GridCard[]> {
  const groups = new Map<number, GridCard[]>()
  for (const card of cards) {
    const group = groups.get(keyOf(card))
    if (group) group.push(card)
    else groups.set(keyOf(card), [card])
  }
  return groups
}

function collectVerticalRuns(lane: number, routes: readonly SideRoute[], slots: SlotPlan): RunCollector {
  const runs = new RunCollector()
  const addRun = (route: SideRoute, col: number, start: number, end: number) => {
    const { from } = route.request
    const isLeaving = lane === from.lane && col === from.col
    runs.add(col, {
      net: from.id,
      low: Math.min(start, end),
      high: Math.max(start, end),
      order: isLeaving ? (end >= start ? -from.row : from.row) : ARRIVING_ORDER + from.row,
    })
  }
  for (const route of routes) {
    if (route.kind === 'straight') continue
    const { from, to } = route.request
    const exit = rowLevel(from.row, slots.exitOffset(from))
    const entry = rowLevel(to.row, slots.entrySlot(route).offset)
    if (route.kind === 'forward' || route.kind === 'hook') {
      addRun(route, from.col, exit, entry)
      continue
    }
    const crossing = route.kind === 'around' ? channelLevel(route.rowChannel) : BELOW_LANE
    if (from.lane === lane) addRun(route, from.col, exit, crossing)
    if (to.lane === lane) addRun(route, arrivalChannel(route), crossing, entry)
  }
  return runs
}

function planColumns(
  { lane, grid: { cols }, metrics }: LaneContent,
  widths: readonly number[],
  routes: readonly SideRoute[],
  slots: SlotPlan,
): LaneColumns {
  const runs = collectVerticalRuns(lane, routes, slots)
  const roomBeforeEntry = { left: new Map<number, number>(), right: new Map<number, number>() }
  const arrowLengths = new Map<number, number>()
  for (const route of routes) {
    if (route.request.to.lane !== lane) continue
    const channel = arrivalChannel(route)
    const { labelWidth, arrowLength } = route.request
    arrowLengths.set(channel, Math.max(arrowLengths.get(channel) ?? 0, arrowLength))
    const room = labelWidth === 0 ? metrics.lineMargin + arrowLength : labelRoom(labelWidth, arrowLength, slots.entrySlot(route).laneCount)
    const rooms = roomBeforeEntry[route.entrySide]
    rooms.set(channel, Math.max(rooms.get(channel) ?? 0, room))
  }
  const channels = Array.from({ length: cols + 1 }, (_, index): TracedChannel => {
    const col = index - 1
    const tracks = runs.plan(col)
    const isFirst = col === -1
    const isLast = col === cols - 1
    const gap = openChannel({
      minSize: isFirst ? metrics.padLeft : isLast ? metrics.padRight : metrics.colGap,
      trackCount: tracks.count,
      before: roomBeforeEntry.right.get(col) ?? emptyRoom(tracks, isFirst, metrics.lineMargin),
      after: roomBeforeEntry.left.get(col) ?? emptyRoom(tracks, isLast, metrics.lineMargin),
      arrowLength: arrowLengths.get(col) ?? 0,
    })
    return { gap, tracks }
  })
  const starts: number[] = []
  let x = 0
  channels.forEach(({ gap }, index) => {
    x += gap.size
    if (index < cols) starts.push(x)
    x += widths[index] ?? 0
  })
  return { channels, starts, widths, width: x }
}

export function trackX({ channels, starts, widths }: LaneColumns, col: number, net: string): number {
  const { gap, tracks } = at(channels, col + 1)
  const channelX = col < 0 ? 0 : at(starts, col) + at(widths, col)
  return channelX + gap.trackAt(tracks.indexOf(net))
}

function canInterleaveRows(routes: readonly EdgeRoute[]): boolean {
  return routes.every(({ kind, request: { from, to } }) => {
    if (kind === 'around' || kind === 'cross-flow') return false
    return Math.abs(to.col - from.col) <= 1
  })
}

function nextRowStart(
  row: number,
  rowStarts: readonly number[],
  channels: readonly TracedChannel[],
  colsInRow: (row: number) => ReadonlySet<number>,
  nodeHeight: number,
): number {
  const own = colsInRow(row)
  const pitch = (index: number) => nodeHeight + (channels[index]?.gap.size ?? 0)
  return Math.max(
    ...rowStarts.map((start, index) => {
      const isSharingColumn = [...colsInRow(index)].some((col) => own.has(col))
      const isEmpty = own.size === 0 || colsInRow(index).size === 0
      return start + (isSharingColumn || isEmpty ? pitch(index) : index === row - 1 ? pitch(index) / 2 : 0)
    }),
  )
}

function planRows(
  { grid: { rows, isEven }, cards, metrics }: LaneContent,
  heights: readonly number[],
  colsInRow: (row: number) => ReadonlySet<number>,
  routes: readonly EdgeRoute[],
  columns: LaneColumns,
): LaneRows {
  const runs = new RunCollector()
  const labelledDrops = new Map<number, { room: number; arrowLength: number }>()
  for (const route of routes) {
    const { from, to, labelWidth, labelBreadth, arrowLength } = route.request
    if (route.kind === 'drop' && labelWidth > 0) {
      const room = labelRoom(labelBreadth, arrowLength)
      if (room > (labelledDrops.get(from.row)?.room ?? 0)) labelledDrops.set(from.row, { room, arrowLength })
    }
    if (route.kind !== 'around') continue
    const leaving = trackX(columns, from.col, from.id)
    const arriving = trackX(columns, route.entrySide === 'left' ? to.col - 1 : to.col, from.id)
    runs.add(route.rowChannel, { net: from.id, low: Math.min(leaving, arriving), high: Math.max(leaving, arriving), order: 0 })
  }

  const starts: number[] = []
  const channels: TracedChannel[] = []
  const isInterleaved = !isEven && canInterleaveRows(routes) && cards.every(({ size }) => size === undefined)
  let y = 0
  let isStaggered = false
  for (let row = 0; row < rows; row += 1) {
    const tracks = runs.plan(row)
    const labelledDrop = labelledDrops.get(row)
    const isLast = row === rows - 1
    const gap = openChannel({
      minSize: isLast ? metrics.padBottom : metrics.rowGap,
      trackCount: tracks.count,
      before: emptyRoom(tracks, false, metrics.lineMargin),
      after: labelledDrop?.room ?? emptyRoom(tracks, isLast, metrics.lineMargin),
      arrowLength: labelledDrop?.arrowLength ?? 0,
    })
    starts.push(y)
    channels.push({ gap, tracks })
    const rowHeight = at(heights, row)
    const bottom = y + rowHeight + gap.size
    if (isLast) return { channels, starts, heights, isStaggered, height: Math.max(...starts) + rowHeight + gap.size }
    y = isInterleaved ? nextRowStart(row + 1, starts, channels, colsInRow, metrics.nodeHeight) : bottom
    isStaggered ||= y < bottom
  }
  return { channels, starts, heights, isStaggered, height: y }
}

function hasSameLabels(a: readonly LabelRequest[], b: readonly LabelRequest[]): boolean {
  return a.every(({ labelWidth, labelBreadth, arrowLength }, index) => {
    const other = b[index]
    return labelWidth === other?.labelWidth && labelBreadth === other.labelBreadth && arrowLength === other.arrowLength
  })
}

export function createLanePlanner(content: LaneContent): (requests: readonly EdgeRequest[]) => LanePlan {
  const { lane, grid, cards, metrics } = content
  const lookup = createCardLookup(cards)
  const byRow = groupCards(cards, ({ row }) => row)
  const byCol = groupCards(cards, ({ col }) => col)
  const sizesOf = (group: readonly GridCard[] = []) => group.map((card) => sizeOnGrid(card, metrics))
  const widths = Array.from({ length: grid.cols }, (_, col) => (byCol.has(col) ? Math.max(...sizesOf(byCol.get(col)).map(({ width }) => width)) : metrics.nodeWidth))
  const heights = Array.from({ length: grid.rows }, (_, row) => (byRow.has(row) ? Math.max(...sizesOf(byRow.get(row)).map(({ height }) => height)) : metrics.nodeHeight))
  const cols = Array.from({ length: grid.rows }, (_, row) => new Set(byRow.get(row)?.map(({ col }) => col)))
  const reaches = new Map([...byRow].map(([row, group]) => [row, Math.min(...sizesOf(group).map(({ height }) => height)) / 2 - SLOT_EDGE_MARGIN]))
  const known: Array<{ requests: readonly EdgeRequest[]; plan: LanePlan }> = []

  const plan = (requests: readonly EdgeRequest[]): LanePlan => {
    const routes = chooseRoutes(requests, lookup, metrics.nodeWidth)
    const sideRoutes = routes.filter(isSideRoute)
    const slots = planSlots(lane, sideRoutes, lookup, (row) => reaches.get(row) ?? Infinity)
    const columns = planColumns(content, widths, sideRoutes, slots)
    return { routes, slots, columns, rows: planRows(content, heights, (row) => at(cols, row), routes, columns) }
  }
  return (requests) => {
    const same = known.find((other) => hasSameLabels(requests, other.requests))
    if (same) return same.plan
    const made = plan(requests)
    known.push({ requests, plan: made })
    return made
  }
}
