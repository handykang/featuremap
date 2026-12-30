import type { Replay } from '@featuremap/schema/browser'
import { frameRect, type CanvasCamera, type Insets } from './canvas-camera'
import type { CanvasLayout, PositionedCard } from './canvas-layout'
import type { Rect, Size } from './minimap'
import { easeInOut, type Easing } from './replay-easing'
import { routeThroughCards, walkRoute, type CardRoute } from './replay-route'
import { buildReplayTimeline, type ReplayMoment, type ReplayTimeline } from './replay-timeline'
import type { Point } from './rounded-path'
import { cardKey } from './versions'

export interface ReplayTrack {
  replay: Replay
  timeline: ReplayTimeline
  stops: readonly PositionedCard[]
  stopOfStep: readonly number[]
  routes: readonly CardRoute[]
  cardKeys: ReadonlySet<string>
  overview: Rect
}

export interface ReplayFraming {
  stage: Size
  screen: Size
  cardZoom: number
  cardTop: number
}

export interface ReplayScene {
  camera: CanvasCamera
  anchor: Point
  presence: number
  dot: Point
  trails: Point[][]
}

const STAGE_MARGIN = 16
const WIDEST_SCREEN = 760
const WIDE_STAGE = 900
const REPLAY_BAR_ROOM = 92
const STACKED_REPLAY_BAR_ROOM = 128
export const SCREEN_HEADER_HEIGHT = 40
export const SCREEN_GAP = 16
const CARD_ZOOM = 0.7
const NARROW_CARD_ZOOM = 0.45
const SMALLEST_CARD_ZOOM = 0.35
const TALLEST_USUAL_CARD = 280
const CARDS_ROOM = 190
const NARROW_CARDS_ROOM = 120
const NEXT_ROW_REACH = 2.3
const OVERVIEW_MAX_ZOOM = 1.2
const SMALLEST_POINTER = 0.65

function boundsOf(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((rect) => rect.x))
  const y = Math.min(...rects.map((rect) => rect.y))
  return {
    x,
    y,
    width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x,
    height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y,
  }
}

export function buildReplayTrack(replay: Replay, layout: CanvasLayout): ReplayTrack | null {
  const cards = replay.steps.map(({ card }) => layout.nodes.find((node) => node.card.id === card))
  if (!cards.every((card) => card !== undefined)) return null
  const isNewStop = (step: number) => step > 0 && cards[step] !== cards[step - 1]
  const stops = cards.filter((_, step) => step === 0 || isNewStop(step))
  const stopOfStep = cards.map((_, step) => cards.slice(0, step + 1).filter((__, earlier) => isNewStop(earlier)).length)
  const flowIds = new Set(stops.map(({ flowId }) => flowId))
  return {
    replay,
    timeline: buildReplayTimeline(replay.steps),
    stops,
    stopOfStep,
    routes: routeThroughCards(layout, stops),
    cardKeys: new Set(stops.map(({ flowId, card }) => cardKey(flowId, card.id))),
    overview: boundsOf(layout.lanes.filter(({ flowId }) => flowIds.has(flowId))),
  }
}

function barRoom({ width }: Size): number {
  return width < WIDE_STAGE ? STACKED_REPLAY_BAR_ROOM : REPLAY_BAR_ROOM
}

function reachBelow(stops: readonly PositionedCard[]): number {
  const own = stops[0]?.height ?? 0
  const reaches = stops.slice(1).map((next, index) => next.y + next.height - (stops[index]?.y ?? next.y))
  return Math.max(own, ...reaches.filter((reach) => reach <= own * NEXT_ROW_REACH))
}

export function frameReplay({ replay, stops }: ReplayTrack, stage: Size): ReplayFraming {
  const aspect = replay.size.width / replay.size.height
  const isNarrow = stage.width < WIDE_STAGE
  const reach = Math.max(1, reachBelow(stops))
  const fitting = (isNarrow ? NARROW_CARDS_ROOM : CARDS_ROOM) / reach
  const smallestZoom = SMALLEST_CARD_ZOOM * Math.min(1, TALLEST_USUAL_CARD / Math.max(1, stops[0]?.height ?? 1))
  const cardZoom = Math.min(isNarrow ? NARROW_CARD_ZOOM : CARD_ZOOM, Math.max(smallestZoom, fitting))
  const cardHeight = reach * cardZoom
  const usableHeight = stage.height - STAGE_MARGIN - barRoom(stage)
  const roomForVideo = usableHeight - SCREEN_HEADER_HEIGHT - SCREEN_GAP - cardHeight
  const width = Math.max(1, Math.min(WIDEST_SCREEN, stage.width - STAGE_MARGIN * 2, roomForVideo * aspect))
  const screen = { width, height: width / aspect + SCREEN_HEADER_HEIGHT }
  const spare = usableHeight - screen.height - SCREEN_GAP - cardHeight
  return { stage, screen, cardZoom, cardTop: STAGE_MARGIN + Math.max(0, spare / 2) + screen.height + SCREEN_GAP }
}

function cameraOnCard({ stage, cardZoom, cardTop }: ReplayFraming, card: PositionedCard): CanvasCamera {
  return {
    zoom: cardZoom,
    x: stage.width / 2 - (card.x + card.width / 2) * cardZoom,
    y: cardTop - card.y * cardZoom,
  }
}

function overviewCamera({ overview }: ReplayTrack, stage: Size): CanvasCamera {
  const insets: Insets = { top: STAGE_MARGIN, right: STAGE_MARGIN, left: STAGE_MARGIN, bottom: barRoom(stage) }
  return frameRect(overview, { stage, insets, maxZoom: OVERVIEW_MAX_ZOOM })
}

const mix = (from: number, to: number, share: number) => from + (to - from) * share
const mixPoints = (from: Point, to: Point, share: number): Point => ({ x: mix(from.x, to.x, share), y: mix(from.y, to.y, share) })
const between = (progress: number, from: number, to: number) => Math.min(1, Math.max(0, (progress - from) / (to - from)))

export function mixCameras(from: CanvasCamera, to: CanvasCamera, share: number, stage: Size): CanvasCamera {
  const middleOf = ({ x, y, zoom }: CanvasCamera): Point => ({
    x: (stage.width / 2 - x) / zoom,
    y: (stage.height / 2 - y) / zoom,
  })
  const middle = mixPoints(middleOf(from), middleOf(to), share)
  const zoom = from.zoom * (to.zoom / from.zoom) ** share
  return { zoom, x: stage.width / 2 - middle.x * zoom, y: stage.height / 2 - middle.y * zoom }
}

const topCenter = ({ x, y, width }: PositionedCard): Point => ({ x: x + width / 2, y })

export function sceneAt(
  track: ReplayTrack,
  framing: ReplayFraming,
  { segment, progress }: ReplayMoment,
  ease: Easing = easeInOut,
): ReplayScene {
  const { stops, stopOfStep, routes } = track
  const { stage } = framing
  const stop = stopOfStep[segment.step] ?? 0
  const card = stops[stop]!
  const restingDot = routes[stop - 1]?.connection.at(-1) ?? routes[0]?.inside[0] ?? topCenter(card)
  const resting: ReplayScene = {
    camera: cameraOnCard(framing, card),
    anchor: topCenter(card),
    presence: 1,
    dot: restingDot,
    trails: routes.slice(0, stop).map(({ connection }) => connection),
  }

  switch (segment.kind) {
    case 'intro':
      return {
        ...resting,
        camera: mixCameras(overviewCamera(track, stage), resting.camera, ease(between(progress, 0.3, 1)), stage),
        presence: ease(between(progress, 0.55, 1)),
      }
    case 'outro':
      return {
        ...resting,
        camera: mixCameras(resting.camera, overviewCamera(track, stage), ease(between(progress, 0.1, 0.65)), stage),
        presence: 1 - ease(between(progress, 0, 0.35)),
      }
    case 'travel': {
      const next = stops[stop + 1]!
      const share = ease(progress)
      const { position, trail } = walkRoute(routes[stop]!, share)
      return {
        ...resting,
        camera: mixCameras(resting.camera, cameraOnCard(framing, next), share, stage),
        anchor: mixPoints(topCenter(card), topCenter(next), share),
        dot: position,
        trails: trail.length > 1 ? [...resting.trails, trail] : resting.trails,
      }
    }
    case 'step':
    case 'wait':
      return resting
  }
}

export function pointerScale(screenWidth: number): number {
  return Math.min(1, Math.max(SMALLEST_POINTER, screenWidth / WIDEST_SCREEN))
}

export interface ReplayFocus {
  others: number
  stops: number
}

export function focusAt({ segment, progress }: ReplayMoment, ease: Easing = easeInOut): ReplayFocus {
  if (segment.kind === 'intro') {
    const share = ease(between(progress, 0.3, 1))
    return { others: share, stops: share }
  }
  return { others: 1, stops: segment.kind === 'outro' ? 1 - ease(between(progress, 0.1, 0.65)) : 1 }
}

export function placeScreen({ stage, screen }: ReplayFraming, camera: CanvasCamera, anchor: Point): Point & { pointerX: number } {
  const anchorX = camera.x + anchor.x * camera.zoom
  const bottom = camera.y + anchor.y * camera.zoom - SCREEN_GAP
  const inside = (value: number, room: number) => Math.min(Math.max(value, STAGE_MARGIN / 2), Math.max(STAGE_MARGIN / 2, room - STAGE_MARGIN / 2))
  const x = inside(anchorX - screen.width / 2, stage.width - screen.width)
  const y = inside(bottom - screen.height, stage.height - screen.height - barRoom(stage) + STAGE_MARGIN)
  return { x, y, pointerX: Math.min(screen.width - 28, Math.max(28, anchorX - x)) }
}
