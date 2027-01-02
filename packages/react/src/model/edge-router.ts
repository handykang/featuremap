import { labelCenterAfter, labelCenterBefore, TRACK_GAP } from './channel-gaps'
import type { EdgeGeometry } from './edge-curve'
import { arrivalChannel, type EdgeRoute, type GridCard, type SideRoute } from './edge-routes'
import { at, sizeOnGrid, trackX, type GridMetrics, type LanePlan } from './lane-plan'
import { RunCollector, type TrackPlan } from './line-tracks'
import { mergeStraightPoints, roundedPath, type Point } from './rounded-path'

export interface EdgePlan {
  metrics: GridMetrics
  lanes: readonly LanePlan[]
  routes: readonly EdgeRoute[]
  bandTracks: readonly TrackPlan[]
}

export interface LanePlace {
  x: number
  band: number
}

export interface LaneFrame extends LanePlace {
  y: number
}

const BAND_MARGIN = 14
const OUTER_MARGIN = 14
const MIN_OUTER_X = 6

export function planBandTracks(lanes: readonly LanePlan[], routes: readonly EdgeRoute[], places: readonly LanePlace[]): TrackPlan[] {
  const runs = new RunCollector()
  const addRun = (band: number, net: string, start: number, end: number) =>
    runs.add(band, { net, low: Math.min(start, end), high: Math.max(start, end), order: 0 })
  for (const route of routes) {
    if (route.kind !== 'cross-flow') continue
    const { from, to } = route.request
    const fromPlace = at(places, from.lane)
    const toPlace = at(places, to.lane)
    const leaving = fromPlace.x + trackX(at(lanes, from.lane).columns, from.col, from.id)
    const arriving = toPlace.x + trackX(at(lanes, to.lane).columns, arrivalChannel(route), from.id)
    if (fromPlace.band === toPlace.band) {
      addRun(fromPlace.band, from.id, leaving, arriving)
    } else {
      addRun(fromPlace.band, from.id, 0, leaving)
      addRun(toPlace.band, from.id, 0, arriving)
    }
  }
  return Array.from({ length: (places.at(-1)?.band ?? 0) + 1 }, (_, band) => runs.plan(band))
}

export function bandGapHeight(tracks: TrackPlan, minHeight: number): number {
  return Math.max(minHeight, BAND_MARGIN * 2 + Math.max(0, tracks.count - 1) * TRACK_GAP)
}

function listOuterNets(routes: readonly EdgeRoute[], places: readonly LanePlace[]): string[] {
  const isCrossingBands = ({ kind, request: { from, to } }: EdgeRoute) =>
    kind === 'cross-flow' && places[from.lane]?.band !== places[to.lane]?.band
  return [...new Set(routes.filter(isCrossingBands).map(({ request }) => request.from.id))]
}

export function outerTracksWidth(routes: readonly EdgeRoute[], places: readonly LanePlace[]): number {
  const { length } = listOuterNets(routes, places)
  return length === 0 ? 0 : MIN_OUTER_X + OUTER_MARGIN + (length - 1) * TRACK_GAP
}

export interface CanvasFrame {
  lanes: readonly LaneFrame[]
  bandBottoms: readonly number[]
}

export function traceEdges({ metrics, lanes: plans, routes, bandTracks }: EdgePlan, { lanes, bandBottoms }: CanvasFrame): EdgeGeometry[] {
  const outerNets = listOuterNets(routes, lanes)
  const boardLeft = Math.min(...lanes.map(({ x }) => x))
  const columnsOf = (lane: number) => at(plans, lane).columns
  const rowsOf = (lane: number) => at(plans, lane).rows
  const slotsOf = (lane: number) => at(plans, lane).slots
  const cardX = ({ lane, col }: GridCard) => at(lanes, lane).x + at(columnsOf(lane).starts, col)
  const rowTop = ({ lane, row }: GridCard) => at(lanes, lane).y + at(rowsOf(lane).starts, row)
  const rowHeight = ({ lane, row }: GridCard) => at(rowsOf(lane).heights, row)
  const centerY = (card: GridCard) => rowTop(card) + rowHeight(card) / 2
  const cardY = (card: GridCard) => rowTop(card) + (rowHeight(card) - sizeOnGrid(card, metrics).height) / 2
  const bandY = (band: number, net: string) =>
    at(bandBottoms, band) + BAND_MARGIN + at(bandTracks, band).indexOf(net) * TRACK_GAP

  const pointsBetween = (route: SideRoute, exit: Point, entry: Point): Point[] => {
    const { from, to } = route.request
    const leavingX = at(lanes, from.lane).x + trackX(columnsOf(from.lane), from.col, from.id)
    const arrivingX = at(lanes, to.lane).x + trackX(columnsOf(to.lane), arrivalChannel(route), from.id)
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
        const { gap, tracks } = at(rowsOf(from.lane).channels, route.rowChannel)
        const y =
          at(lanes, from.lane).y +
          at(rowsOf(from.lane).starts, route.rowChannel) +
          at(rowsOf(from.lane).heights, route.rowChannel) +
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

  return routes.map((route): EdgeGeometry => {
    const { from, to } = route.request
    if (route.kind === 'drop') {
      const [fromSize, toSize] = [sizeOnGrid(from, metrics), sizeOnGrid(to, metrics)]
      const x = cardX(from) + Math.min(fromSize.width, toSize.width) / 2
      const rowBottom = rowTop(from) + rowHeight(from)
      const { gap } = at(rowsOf(from.lane).channels, from.row)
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
    const slot = slotsOf(to.lane).entrySlot(route)
    const exit = { x: cardX(from) + sizeOnGrid(from, metrics).width, y: centerY(from) + slotsOf(from.lane).exitOffset(from) }
    const isFromLeft = route.entrySide === 'left'
    const entry = { x: cardX(to) + (isFromLeft ? 0 : sizeOnGrid(to, metrics).width), y: centerY(to) + slot.offset }
    const { gap } = at(columnsOf(to.lane).channels, arrivalChannel(route) + 1)
    const corners = mergeStraightPoints([exit, ...pointsBetween(route, exit, entry), entry])
    return {
      path: roundedPath(corners),
      corners,
      labelX: isFromLeft
        ? entry.x - gap.size + labelCenterBefore(gap, slot.lane, slot.laneCount)
        : cardX(to) + at(columnsOf(to.lane).widths, to.col) + labelCenterAfter(gap, slot.lane, slot.laneCount),
      labelY: entry.y,
    }
  })
}
