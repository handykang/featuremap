import {
  labelCenterAfter,
  labelCenterBefore,
  labelRoom,
  openChannel,
  TRACK_GAP,
  type ChannelGap,
} from './channel-gaps'
import type { EdgeGeometry } from './edge-curve'
import {
  arrivalChannel,
  chooseRoutes,
  createCardLookup,
  isSideRoute,
  type EdgeRequest,
  type EdgeRoute,
  type GridCard,
  type SideRoute,
} from './edge-routes'
import { planSlots, type SlotPlan } from './edge-slots'
import { RunCollector, type TrackPlan } from './line-tracks'
import type { Size } from './minimap'
import { mergeStraightPoints, roundedPath, type Point } from './rounded-path'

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
  isEven?: boolean
}

export interface EdgePlanInput {
  metrics: GridMetrics
  lanes: readonly LaneGrid[]
  cards: readonly GridCard[]
  edges: readonly EdgeRequest[]
}

interface TracedChannel {
  gap: ChannelGap
  tracks: TrackPlan
}

export interface ColumnPlan {
  routes: EdgeRoute[]
  slots: SlotPlan
  channel: (lane: number, col: number) => TracedChannel
  colX: (lane: number, col: number) => number
  colWidth: (lane: number, col: number) => number
  laneWidth: (lane: number) => number
}

export interface RowPlan {
  channel: (lane: number, row: number) => TracedChannel
  rowY: (lane: number, row: number) => number
  rowHeight: (lane: number, row: number) => number
  rowsHeight: (lane: number) => number
  isStaggered: (lane: number) => boolean
  bandTracks: (band: number) => TrackPlan
}

export interface LanePlace {
  x: number
  band: number
}

export interface LaneFrame extends LanePlace {
  y: number
}

const EDGE_OF_LANE = 14
const SLOT_EDGE_MARGIN = 16
const ROW_LEVELS = 1000
const BELOW_LANE = 1e6
const ARRIVING_ORDER = 1e4
const BAND_MARGIN = 14
const OUTER_MARGIN = 14
const MIN_OUTER_X = 6

const rowLevel = (row: number, offset: number) => row * ROW_LEVELS + offset
const channelLevel = (row: number) => (row + 0.5) * ROW_LEVELS
const channelKey = (lane: number, index: number) => `${lane}|${index}`

export function sizeOnGrid({ size }: GridCard, { nodeWidth, nodeHeight }: GridMetrics): Size {
  return size ?? { width: nodeWidth, height: nodeHeight }
}

function planVerticalRuns(routes: readonly SideRoute[], slots: SlotPlan): RunCollector {
  const runs = new RunCollector()
  const addRun = (route: SideRoute, lane: number, col: number, start: number, end: number) => {
    const { from } = route.request
    const isLeaving = lane === from.lane && col === from.col
    runs.add(channelKey(lane, col), {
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
      addRun(route, from.lane, from.col, exit, entry)
      continue
    }
    const crossing = route.kind === 'around' ? channelLevel(route.rowChannel) : BELOW_LANE
    addRun(route, from.lane, from.col, exit, crossing)
    addRun(route, to.lane, arrivalChannel(route), crossing, entry)
  }
  return runs
}

export function planColumns({ metrics, lanes, cards, edges }: EdgePlanInput): ColumnPlan {
  const lookup = createCardLookup(cards)
  const routes = chooseRoutes(edges, lookup, metrics.nodeWidth)
  const sideRoutes = routes.filter(isSideRoute)
  const reachOf = (lane: number, row: number) => {
    const heights = cards.filter((card) => card.lane === lane && card.row === row).map((card) => sizeOnGrid(card, metrics).height)
    return Math.min(...heights) / 2 - SLOT_EDGE_MARGIN
  }
  const slots = planSlots(sideRoutes, lookup, reachOf)
  const runs = planVerticalRuns(sideRoutes, slots)

  const entryRoom = new Map<string, number>()
  const arrowLengths = new Map<string, number>()
  for (const route of sideRoutes) {
    const channel = channelKey(route.request.to.lane, arrivalChannel(route))
    const key = `${route.entrySide}|${channel}`
    const { labelWidth, arrowLength } = route.request
    arrowLengths.set(channel, Math.max(arrowLengths.get(channel) ?? 0, arrowLength))
    const room = labelWidth === 0 ? metrics.lineMargin + arrowLength : labelRoom(labelWidth, arrowLength, slots.entrySlot(route).laneCount)
    entryRoom.set(key, Math.max(entryRoom.get(key) ?? 0, room))
  }

  const lanePlans = lanes.map(({ cols }, lane) => {
    const channels = Array.from({ length: cols + 1 }, (_, index): TracedChannel => {
      const col = index - 1
      const key = channelKey(lane, col)
      const tracks = runs.plan(key)
      const isFirst = col === -1
      const isLast = col === cols - 1
      const gap = openChannel({
        minSize: isFirst ? metrics.padLeft : isLast ? metrics.padRight : metrics.colGap,
        trackCount: tracks.count,
        before: entryRoom.get(`right|${key}`) ?? emptyRoom(tracks, isFirst, metrics.lineMargin),
        after: entryRoom.get(`left|${key}`) ?? emptyRoom(tracks, isLast, metrics.lineMargin),
        arrowLength: arrowLengths.get(key) ?? 0,
      })
      return { gap, tracks }
    })
    const colWidths = Array.from({ length: cols }, (_, col) => {
      const widths = cards.filter((card) => card.lane === lane && card.col === col).map((card) => sizeOnGrid(card, metrics).width)
      return widths.length > 0 ? Math.max(...widths) : metrics.nodeWidth
    })
    const colStarts: number[] = []
    let x = 0
    channels.forEach(({ gap }, index) => {
      x += gap.size
      if (index < cols) colStarts.push(x)
      x += colWidths[index] ?? 0
    })
    return { channels, colStarts, colWidths, width: x }
  })

  const lanePlan = (lane: number) => {
    const plan = lanePlans[lane]
    if (!plan) throw new RangeError(`Unknown lane ${lane}`)
    return plan
  }
  return {
    routes,
    slots,
    channel: (lane, col) => at(lanePlan(lane).channels, col + 1),
    colX: (lane, col) => at(lanePlan(lane).colStarts, col),
    colWidth: (lane, col) => at(lanePlan(lane).colWidths, col),
    laneWidth: (lane) => lanePlan(lane).width,
  }
}

function emptyRoom(tracks: TrackPlan, isLaneEdge: boolean, lineMargin: number): number {
  if (tracks.count === 0) return 0
  return isLaneEdge ? EDGE_OF_LANE : lineMargin
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[index]
  if (item === undefined) throw new RangeError(`Index ${index} is outside 0..${items.length - 1}`)
  return item
}

function trackX(columns: ColumnPlan, lane: number, col: number, net: string): number {
  const { gap, tracks } = columns.channel(lane, col)
  const channelX = col < 0 ? 0 : columns.colX(lane, col) + columns.colWidth(lane, col)
  return channelX + gap.trackAt(tracks.indexOf(net))
}

function canInterleaveRows(lane: number, routes: readonly EdgeRoute[]): boolean {
  return routes.every(({ kind, request: { from, to } }) => {
    if (from.lane !== lane && to.lane !== lane) return true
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

export function planRows(
  { metrics, lanes, cards }: EdgePlanInput,
  columns: ColumnPlan,
  places: readonly LanePlace[],
): RowPlan {
  const runs = new RunCollector()
  const bandRuns = new RunCollector()
  const labelledDrops = new Map<string, { room: number; arrowLength: number }>()
  const addRun = (target: RunCollector, key: string, net: string, start: number, end: number) =>
    target.add(key, { net, low: Math.min(start, end), high: Math.max(start, end), order: 0 })

  for (const route of columns.routes) {
    const { from, to, labelWidth, labelBreadth, arrowLength } = route.request
    if (route.kind === 'drop' && labelWidth > 0) {
      const key = channelKey(from.lane, from.row)
      const room = labelRoom(labelBreadth, arrowLength)
      if (room > (labelledDrops.get(key)?.room ?? 0)) labelledDrops.set(key, { room, arrowLength })
    }
    if (route.kind !== 'around' && route.kind !== 'cross-flow') continue
    const leaving = trackX(columns, from.lane, from.col, from.id)
    const arriving = trackX(columns, to.lane, arrivalChannel(route), from.id)
    if (route.kind === 'around') {
      addRun(runs, channelKey(from.lane, route.rowChannel), from.id, leaving, arriving)
      continue
    }
    const fromPlace = at(places, from.lane)
    const toPlace = at(places, to.lane)
    if (fromPlace.band === toPlace.band) {
      addRun(bandRuns, `${fromPlace.band}`, from.id, fromPlace.x + leaving, toPlace.x + arriving)
    } else {
      addRun(bandRuns, `${fromPlace.band}`, from.id, 0, fromPlace.x + leaving)
      addRun(bandRuns, `${toPlace.band}`, from.id, 0, toPlace.x + arriving)
    }
  }

  const lanePlans = lanes.map(({ rows, isEven = false }, lane) => {
    const rowStarts: number[] = []
    const channels: TracedChannel[] = []
    const own = cards.filter((card) => card.lane === lane)
    const isInterleaved = !isEven && canInterleaveRows(lane, columns.routes) && own.every(({ size }) => size === undefined)
    const rowHeights = Array.from({ length: rows }, (_, row) => {
      const heights = own.filter((card) => card.row === row).map((card) => sizeOnGrid(card, metrics).height)
      return heights.length > 0 ? Math.max(...heights) : metrics.nodeHeight
    })
    const colsInRow = (row: number) =>
      new Set(own.filter((card) => card.row === row).map(({ col }) => col))
    let y = 0
    let isStaggered = false
    for (let row = 0; row < rows; row += 1) {
      const key = channelKey(lane, row)
      const tracks = runs.plan(key)
      const labelledDrop = labelledDrops.get(key)
      const isLast = row === rows - 1
      const gap = openChannel({
        minSize: isLast ? metrics.padBottom : metrics.rowGap,
        trackCount: tracks.count,
        before: emptyRoom(tracks, false, metrics.lineMargin),
        after: labelledDrop?.room ?? emptyRoom(tracks, isLast, metrics.lineMargin),
        arrowLength: labelledDrop?.arrowLength ?? 0,
      })
      rowStarts.push(y)
      channels.push({ gap, tracks })
      const rowHeight = at(rowHeights, row)
      const bottom = y + rowHeight + gap.size
      if (isLast) return { rowStarts, rowHeights, channels, isStaggered, height: Math.max(...rowStarts) + rowHeight + gap.size }
      y = isInterleaved ? nextRowStart(row + 1, rowStarts, channels, colsInRow, metrics.nodeHeight) : bottom
      isStaggered ||= y < bottom
    }
    return { rowStarts, rowHeights, channels, isStaggered, height: y }
  })

  return {
    channel: (lane, row) => at(at(lanePlans, lane).channels, row),
    rowY: (lane, row) => at(at(lanePlans, lane).rowStarts, row),
    rowHeight: (lane, row) => at(at(lanePlans, lane).rowHeights, row),
    rowsHeight: (lane) => at(lanePlans, lane).height,
    isStaggered: (lane) => at(lanePlans, lane).isStaggered,
    bandTracks: (band) => bandRuns.plan(`${band}`),
  }
}

export function bandGapHeight(tracks: TrackPlan, minHeight: number): number {
  return Math.max(minHeight, BAND_MARGIN * 2 + Math.max(0, tracks.count - 1) * TRACK_GAP)
}

function listOuterNets(columns: ColumnPlan, places: readonly LanePlace[]): string[] {
  const isCrossingBands = ({ kind, request: { from, to } }: EdgeRoute) =>
    kind === 'cross-flow' && places[from.lane]?.band !== places[to.lane]?.band
  return [...new Set(columns.routes.filter(isCrossingBands).map(({ request }) => request.from.id))]
}

export function outerTracksWidth(columns: ColumnPlan, places: readonly LanePlace[]): number {
  const { length } = listOuterNets(columns, places)
  return length === 0 ? 0 : MIN_OUTER_X + OUTER_MARGIN + (length - 1) * TRACK_GAP
}

export interface CanvasFrame {
  lanes: readonly LaneFrame[]
  bandBottoms: readonly number[]
}

export function traceEdges(
  { metrics }: EdgePlanInput,
  columns: ColumnPlan,
  rows: RowPlan,
  { lanes, bandBottoms }: CanvasFrame,
): EdgeGeometry[] {
  const outerNets = listOuterNets(columns, lanes)
  const boardLeft = Math.min(...lanes.map(({ x }) => x))
  const cardX = ({ lane, col }: GridCard) => at(lanes, lane).x + columns.colX(lane, col)
  const rowTop = ({ lane, row }: GridCard) => at(lanes, lane).y + rows.rowY(lane, row)
  const centerY = (card: GridCard) => rowTop(card) + rows.rowHeight(card.lane, card.row) / 2
  const cardY = (card: GridCard) => rowTop(card) + (rows.rowHeight(card.lane, card.row) - sizeOnGrid(card, metrics).height) / 2
  const bandY = (band: number, net: string) =>
    at(bandBottoms, band) + BAND_MARGIN + rows.bandTracks(band).indexOf(net) * TRACK_GAP

  const pointsBetween = (route: SideRoute, exit: Point, entry: Point): Point[] => {
    const { from, to } = route.request
    const leavingX = at(lanes, from.lane).x + trackX(columns, from.lane, from.col, from.id)
    const arrivingX = at(lanes, to.lane).x + trackX(columns, to.lane, arrivalChannel(route), from.id)
    switch (route.kind) {
      case 'straight':
        return []
      case 'forward':
      case 'hook':
        return [
          { x: leavingX, y: exit.y },
          { x: leavingX, y: entry.y },
        ]
      case 'around': {
        const { gap, tracks } = rows.channel(from.lane, route.rowChannel)
        const y =
          at(lanes, from.lane).y +
          rows.rowY(from.lane, route.rowChannel) +
          rows.rowHeight(from.lane, route.rowChannel) +
          gap.trackAt(tracks.indexOf(from.id))
        return [
          { x: leavingX, y: exit.y },
          { x: leavingX, y },
          { x: arrivingX, y },
          { x: arrivingX, y: entry.y },
        ]
      }
      case 'cross-flow': {
        const fromBand = at(lanes, from.lane).band
        const toBand = at(lanes, to.lane).band
        const leavingY = bandY(fromBand, from.id)
        const arrivingY = bandY(toBand, from.id)
        const outerX = boardLeft - OUTER_MARGIN - outerNets.indexOf(from.id) * TRACK_GAP
        const viaMargin =
          fromBand === toBand
            ? []
            : [
                { x: outerX, y: leavingY },
                { x: outerX, y: arrivingY },
              ]
        return [
          { x: leavingX, y: exit.y },
          { x: leavingX, y: leavingY },
          ...viaMargin,
          { x: arrivingX, y: arrivingY },
          { x: arrivingX, y: entry.y },
        ]
      }
    }
  }

  return columns.routes.map((route): EdgeGeometry => {
    const { from, to } = route.request
    if (route.kind === 'drop') {
      const [fromSize, toSize] = [sizeOnGrid(from, metrics), sizeOnGrid(to, metrics)]
      const x = cardX(from) + Math.min(fromSize.width, toSize.width) / 2
      const rowBottom = rowTop(from) + rows.rowHeight(from.lane, from.row)
      const { gap } = rows.channel(from.lane, from.row)
      const corners = [
        { x, y: cardY(from) + fromSize.height },
        { x, y: cardY(to) },
      ]
      return {
        path: roundedPath(corners),
        corners,
        labelX: x,
        labelY: rowBottom + labelCenterBefore(gap),
      }
    }
    const slot = columns.slots.entrySlot(route)
    const exit = { x: cardX(from) + sizeOnGrid(from, metrics).width, y: centerY(from) + columns.slots.exitOffset(from) }
    const isFromLeft = route.entrySide === 'left'
    const entry = { x: cardX(to) + (isFromLeft ? 0 : sizeOnGrid(to, metrics).width), y: centerY(to) + slot.offset }
    const { gap } = columns.channel(to.lane, arrivalChannel(route))
    const corners = mergeStraightPoints([exit, ...pointsBetween(route, exit, entry), entry])
    return {
      path: roundedPath(corners),
      corners,
      labelX: isFromLeft
        ? entry.x - gap.size + labelCenterBefore(gap, slot.lane, slot.laneCount)
        : cardX(to) + columns.colWidth(to.lane, to.col) + labelCenterAfter(gap, slot.lane, slot.laneCount),
      labelY: entry.y,
    }
  })
}
