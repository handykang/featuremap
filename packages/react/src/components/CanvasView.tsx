import type { CardChange, DiffSummary, EdgeChange, Flow, FlowChange, Language, Meta, UseChange } from '@featuremap/schema/browser'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react'
import type { CellById } from '../model/board-plan'
import {
  dotGapOnScreen,
  findCenterSpot,
  frameFromStart,
  showItem,
  frameRect,
  keepSpotCentered,
  zoomAt,
  type CanvasCamera,
  type CenterSpot,
  type Insets,
} from '../model/canvas-camera'
import {
  drawCanvas,
  planCanvas,
  type CanvasLayout,
  type EdgeStyle,
  type FlowDirection,
  type PositionedCard,
} from '../model/canvas-layout'
import { acceptsCanvasShortcut, resolveCanvasShortcut, type CanvasShortcut } from '../model/canvas-shortcuts'
import { chooseCardShape, resizeImages, widthForNames, type CardShape } from '../model/card-shape'
import { labelScaleAt } from '../model/label-size'
import {
  hasVisibleCard,
  listNavigatorCards,
  nearestCardIndex,
  stepIndex,
  summarizeFlows,
  type CanvasPlace,
} from '../model/card-navigator'
import { ALL_FLOWS, type UseRef } from '../model/deep-link'
import { listPlaced, type MovingCards } from '../model/moving-cards'
import { computeContentBounds, computeVisibleWorldRect, type Rect, type Size } from '../model/minimap'
import { chooseOpeningView, FIT_ZOOM } from '../model/opening-view'
import { easeInOut, jumpHalfway } from '../model/replay-easing'
import { buildReplayTrack, frameReplay } from '../model/replay-scene'
import type { StoryFlow } from '../model/story-flow'
import { cardKey } from '../model/versions'
import type { StoryPicking } from '../lib/hooks/use-storyline'
import { usePlayerCardKey, useReplayFocus } from '../lib/hooks/use-replay-focus'
import { useReducedMotion } from '../lib/hooks/use-reduced-motion'
import { useReplayCamera } from '../lib/hooks/use-replay-camera'
import type { ReplayControls, ReplaySession } from '../lib/hooks/use-replay-session'
import { useArranging, type HeldSpot } from '../lib/hooks/use-arranging'
import { useCardPlaces } from '../lib/hooks/use-card-places'
import { useFlowImage } from '../lib/hooks/use-flow-image'
import { useCameraValue, useCanvasCamera, type CameraController } from '../lib/hooks/use-canvas-camera'
import { useLanguage } from '../lib/hooks/use-language'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useAreChecksShown } from '../lib/checks'
import { useCoverChoice } from '../lib/cover'
import { useIsReader } from '../lib/reader'
import { useViewSettings } from '../lib/view-settings'
import { cn } from '../lib/utils'
import { CanvasBoard } from './CanvasBoard'
import { CanvasLocation } from './CanvasLocation'
import { CanvasMinimap } from './CanvasMinimap'
import { CanvasNavigator } from './CanvasNavigator'
import { CardConditionsPopover, type LeavingLine } from './CardConditionsPopover'
import { FlowImageSheet } from './FlowImageSheet'
import { FlowImageToast } from './FlowImageToast'
import { NoScreens } from './NoScreens'
import { OriginalPlacesButton, PlacesNoticeToast, type ResetPlace } from './PlacesControls'
import { ReplayBar } from './ReplayBar'
import { ReplayScreen } from './ReplayScreen'
import { ReplayDot, ReplayTrail } from './ReplayTrail'

export interface CardRequest {
  cardId: string
}

export interface CanvasViewProps {
  meta: Meta
  mapName?: string | null
  flows: Flow[]
  mapFlows?: readonly Flow[]
  allFlows: Flow[]
  useSources?: readonly Flow[]
  storyFlows?: readonly Flow[]
  storyFlow?: StoryFlow | null
  selectedFlowId: string
  selectedCardId: string | null
  selectedUse?: UseRef | null
  picking?: StoryPicking | null
  cardRequest?: CardRequest | null
  isDiffEnabled: boolean
  diffSummary: DiffSummary
  flowChangesById: ReadonlyMap<string, FlowChange>
  cardChangesByKey: ReadonlyMap<string, CardChange>
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>
  useChangesByKey?: ReadonlyMap<string, UseChange>
  areShortcutsEnabled: boolean
  edgeStyle: EdgeStyle
  replaySession?: ReplaySession | null
  isPresenting?: boolean
  coveredWidth?: number
  resetPlace?: ResetPlace
  resolveImageUrl?: (path: string) => string
  onSelectFlow: (flowId: string) => void
  onSelectCard: (flowId: string, cardId: string, usedAt?: UseRef) => void
  onCloseReplay?: () => void
  onReplayReady?: (controls: ReplayControls) => void
}

interface FocusSession {
  returnTo: CanvasCamera
  layout: CanvasLayout
}

interface ShownCanvas {
  layout: CanvasLayout
  arranged: ReadonlyMap<string, CellById>
  nameArea: Size | undefined
  direction: FlowDirection
  selectedFlowId: string
  selectedCardId: string | null
  selectedUseKey: string | null
  cardRequest: CardRequest | null
  language: Language
  imagePercent: number
}

interface HeldCenter {
  spot: CenterSpot
  camera: CanvasCamera
}

const NO_FLOWS: readonly Flow[] = []
const keyedItemsOf = (layout: CanvasLayout) => listPlaced(layout).map((item) => ({ ...item, key: cardKey(item.flowId, item.id) }))
const useKeyOf = ({ flowId, useId }: UseRef) => cardKey(flowId, useId)
const doNothing = () => undefined
const NO_CHANGES: ReadonlyMap<string, never> = new Map<string, never>()
const DEFAULT_CAMERA: CanvasCamera = { x: 16, y: 54, zoom: 0.92 }
const DEFAULT_STAGE: Size = { width: 960, height: 600 }
const CARD_ZOOM = 2
const CARD_SELECTOR = '[data-canvas-node="true"], [data-reused-flow]'
const READER_READABLE_ZOOM = 0.6
const SMALL_ZOOM = 0.6
const TINY_ZOOM = 0.42
const PHONE_MAX_STAGE_WIDTH = 640
const PHONE_START_ZOOM = 0.8
const BUTTON_ZOOM_STEP = 0.12
const WHEEL_ZOOM_STEP = 0.08
const CLICK_SLOP = 4
const LONG_PRESS_MS = 450
const LONG_PRESS_SLOP = 10
const GRIP_TOP_ROOM = 8
const MINIMAP_MIN_STAGE_WIDTH = 760
const STACKED_MAX_STAGE_WIDTH = 900
const STORY_TRAY_HEIGHT = 84
const STACKED_TOGGLE_HEIGHT = 48
const CARD_MIN_ROOM = 320
const SAME_WIDTH = 24
const SAME_HEIGHT = 120

function hasRoomForMinimap({ width }: Size, isPicking: boolean): boolean {
  return width >= (isPicking ? STACKED_MAX_STAGE_WIDTH : MINIMAP_MIN_STAGE_WIDTH)
}

function stageInsets(stage: Size, hasLegend: boolean, isPicking: boolean): Insets {
  const isStacked = stage.width < STACKED_MAX_STAGE_WIDTH
  const isLegendStacked = hasLegend && isStacked
  const toggleRoom = isStacked ? STACKED_TOGGLE_HEIGHT : 0
  const trayRoom = isPicking ? STORY_TRAY_HEIGHT : 0
  return {
    top: isLegendStacked ? 100 : 64,
    bottom: 76 + toggleRoom + trayRoom,
    left: 16,
    right: 16,
  }
}

function cardInsets(insets: Insets, stage: Size, coveredWidth: number): Insets {
  const isCardVisibleBeside = coveredWidth > 0 && stage.width - coveredWidth >= CARD_MIN_ROOM
  if (isCardVisibleBeside) return { ...insets, right: coveredWidth + insets.left }
  const side = Math.max(insets.left, insets.right)
  return { ...insets, left: side, right: side }
}

function areaInside({ width, height }: Size, { top, right, bottom, left }: Insets): Size {
  return { width: Math.max(width - left - right, 1), height: Math.max(height - top - bottom, 1) }
}

function useSettledStage(stage: Size): Size {
  const [settled, setSettled] = useState(stage)
  const isSame = Math.abs(settled.width - stage.width) < SAME_WIDTH && Math.abs(settled.height - stage.height) < SAME_HEIGHT
  if (!isSame) setSettled(stage)
  return isSame ? settled : stage
}

function isSameCamera(a: CanvasCamera, b: CanvasCamera): boolean {
  return a.x === b.x && a.y === b.y && a.zoom === b.zoom
}

const neverChanges = () => doNothing

function useStageSize() {
  const stageRef = useRef<HTMLElement>(null)
  const isOnServer = useSyncExternalStore(neverChanges, () => false, () => true)
  const [hasLooked, setHasLooked] = useState(false)
  const [measured, setMeasured] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      const next = { width: stage.clientWidth, height: stage.clientHeight }
      if (next.width === 0 || next.height === 0) return
      setMeasured((current) =>
        current?.width === next.width && current.height === next.height ? current : next,
      )
    }
    measure()
    setHasLooked(true)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [])
  return { stageRef, stageSize: measured ?? DEFAULT_STAGE, isMeasured: measured !== null, isReadyToDraw: hasLooked || isOnServer }
}

function useLatest<T>(value: T) {
  const ref = useRef(value)
  useLayoutEffect(() => {
    ref.current = value
  })
  return ref
}

export function CanvasView({
  meta,
  mapName = null,
  flows,
  mapFlows = flows,
  allFlows,
  useSources = allFlows,
  storyFlows = NO_FLOWS,
  storyFlow = null,
  selectedFlowId,
  selectedCardId,
  selectedUse = null,
  picking = null,
  cardRequest = null,
  isDiffEnabled,
  diffSummary,
  flowChangesById,
  cardChangesByKey,
  edgeChangesByKey,
  useChangesByKey = NO_CHANGES,
  areShortcutsEnabled,
  edgeStyle,
  replaySession = null,
  isPresenting = false,
  coveredWidth = 0,
  resetPlace = 'roomy',
  resolveImageUrl,
  onSelectFlow,
  onSelectCard,
  onCloseReplay = doNothing,
  onReplayReady,
}: CanvasViewProps) {
  const t = useViewerText()
  const language = useLanguage()
  const camera = useCanvasCamera(DEFAULT_CAMERA)
  const shouldReduceMotion = useReducedMotion()
  const { stageRef, stageSize, isMeasured, isReadyToDraw } = useStageSize()
  const popoverId = useId()
  const isReader = useIsReader()
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isMinimapDragging, setIsMinimapDragging] = useState(false)
  const [place, setPlace] = useState<CanvasPlace | null>(null)
  const [focusSession, setFocusSession] = useState<FocusSession | null>(null)
  const [moving, setMoving] = useState<MovingCards | null>(null)
  const longPress = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)
  const isClickSpent = useRef(false)
  const dragOrigin = useRef<{ pointerId: number; x: number; y: number; panX: number; panY: number } | null>(null)
  const shownCanvas = useRef<ShownCanvas | null>(null)
  const cardOpenedHere = useRef<string | null>(null)
  const fittedCamera = useRef<CanvasCamera | null>(null)
  const heldCenter = useRef<HeldCenter | null>(null)
  const cameraAfterReplay = useRef<CanvasCamera | null>(null)
  const cameraBeforeReplay = useRef<{ camera: CanvasCamera; stageWidth: number } | null>(null)

  const visibleChanges = isDiffEnabled ? cardChangesByKey : NO_CHANGES
  const visibleEdgeChanges = isDiffEnabled ? edgeChangesByKey : NO_CHANGES
  const coverChoice = useCoverChoice()
  const areChecksShown = useAreChecksShown()
  const isNarrow = isMeasured && stageSize.width < PHONE_MAX_STAGE_WIDTH
  const direction: FlowDirection = isNarrow && !replaySession ? 'downward' : 'sideways'
  const cardShape = useMemo(
    () => chooseCardShape(flows.flatMap((flow) => flow.cards), meta, coverChoice, areChecksShown),
    [flows, meta, coverChoice, areChecksShown],
  )
  const { imagePercent } = useViewSettings()
  const resizedShape = useMemo(
    () => resizeImages(cardShape, flows.flatMap((flow) => flow.cards), meta, coverChoice, imagePercent / 100),
    [cardShape, flows, meta, coverChoice, imagePercent],
  )
  const settledStage = useSettledStage(stageSize)
  const nameArea = useMemo(
    () => (isMeasured ? areaInside(settledStage, stageInsets(settledStage, isDiffEnabled, false)) : undefined),
    [isMeasured, settledStage, isDiffEnabled],
  )
  const visibleUseChanges = isDiffEnabled ? useChangesByKey : NO_CHANGES
  const removedKeys = useMemo(
    () => new Set([...visibleChanges, ...visibleUseChanges].flatMap(([key, { type }]) => (type === 'removed' ? [key] : []))),
    [visibleChanges, visibleUseChanges],
  )
  const places = useCardPlaces({ mapName, flows: mapFlows, sources: useSources, removedKeys })
  const arranged = useMemo(() => {
    const redrawn = moving?.isRedrawn ? places.byFlow.get(moving.flowId) : undefined
    return redrawn ? new Map([...places.arranged, [redrawn.flowId, redrawn.current] as const]) : places.arranged
  }, [places.byFlow, places.arranged, moving])
  const planAt = useCallback(
    (shape: CardShape) => planCanvas({ flows, edgeChangesByKey: visibleEdgeChanges, edgeStyle, shape, direction, area: nameArea, sources: useSources, arranged }),
    [flows, visibleEdgeChanges, edgeStyle, direction, nameArea, useSources, arranged],
  )
  const usualPlan = useMemo(() => (isReadyToDraw ? planAt(cardShape) : null), [isReadyToDraw, planAt, cardShape])
  const plannedWidth = widthForNames(cardShape, resizedShape, direction)
  const plan = useMemo(
    () => (!usualPlan || plannedWidth === cardShape.width ? usualPlan : planAt({ ...cardShape, width: plannedWidth })),
    [usualPlan, planAt, cardShape, plannedWidth],
  )
  const layout = useMemo(() => drawCanvas(plan, resizedShape), [plan, resizedShape])
  const cards = useMemo(
    () => listNavigatorCards(layout, visibleChanges, isDiffEnabled),
    [layout, visibleChanges, isDiffEnabled],
  )
  const [flowSummaries = [], storySummaries] = useMemo(
    () =>
      [allFlows, storyFlows].map((group) =>
        summarizeFlows(group, isDiffEnabled ? flowChangesById : NO_CHANGES, meta, t, coverChoice),
      ),
    [allFlows, storyFlows, isDiffEnabled, flowChangesById, meta, t, coverChoice],
  )

  const player = replaySession?.player ?? null
  const replayEase = shouldReduceMotion ? jumpHalfway : easeInOut
  const track = useMemo(
    () => (replaySession ? buildReplayTrack(replaySession.replay, layout) : null),
    [replaySession, layout],
  )
  const framing = useMemo(() => (track ? frameReplay(track, stageSize) : null), [track, stageSize])
  const replayCardKey = usePlayerCardKey(player, track)
  const replayLayer = replaySession && track && framing ? { session: replaySession, track, framing, ease: replayEase } : null

  const currentIndex = place?.cardKey ? cards.findIndex((card) => card.key === place.cardKey) : -1
  const pressedPlace = layout.uses.find(({ key }) => key === place?.reused?.useKey)
  const besideIndex = pressedPlace ? nearestCardIndex(cards, pressedPlace) : -1
  const currentCard = cards[currentIndex]
  const selectedUseKey = selectedUse && useKeyOf(selectedUse)
  const isFocusMode = focusSession !== null && currentCard !== undefined
  const currentFlowId = place?.flowId ?? (selectedFlowId === ALL_FLOWS ? null : selectedFlowId)
  const hasMinimap = isMeasured && !isReader && hasRoomForMinimap(stageSize, picking !== null)
  const insets = stageInsets(stageSize, isDiffEnabled, picking !== null)

  const canArrange = mapName !== null && !replaySession && !isPresenting && !picking && !storyFlow
  const isReadingCard = isReader && coveredWidth > 0
  const selectItem = useCallback((key: string | null) => {
    if (key === null) {
      setPlace(null)
      return
    }
    const { layout: shown } = shownCanvas.current ?? {}
    const use = shown?.uses.find((candidate) => candidate.key === key)
    const node = shown?.nodes.find(({ flowId, card }) => cardKey(flowId, card.id) === key)
    if (use) setPlace((current) => (current?.reused?.useKey === key ? current : { flowId: use.flowId, cardKey: null, reused: { useKey: key, cardId: '' } }))
    else if (node) setPlace({ flowId: node.flowId, cardKey: key })
  }, [])
  const arranging = useArranging({
    canArrange,
    hasGrips: !isFocusMode && !isReadingCard,
    meta,
    layout,
    camera,
    stageRef,
    stageSize,
    topEdge: insets.top - GRIP_TOP_ROOM,
    places,
    moving,
    selectedKey: currentCard?.key ?? place?.reused?.useKey ?? null,
    isInstant: shouldReduceMotion,
    resolveImageUrl,
    onMovingChange: setMoving,
    onSelect: selectItem,
  })
  const flowImage = useFlowImage(layout, meta.name)
  const canSaveFlowImage = !isReader && !replaySession && !isPresenting && !picking
  const boardFlowImages = useMemo(
    () => (canSaveFlowImage ? { busyFlowId: flowImage.busyFlowId, onPick: flowImage.make } : null),
    [canSaveFlowImage, flowImage.busyFlowId, flowImage.make],
  )
  const movedCount = [...places.byFlow.values()].reduce(
    (sum, { flowId, movedIds }) => (selectedFlowId === ALL_FLOWS || flowId === selectedFlowId ? sum + movedIds.size : sum),
    0,
  )

  const travelTo = (target: CanvasCamera) => {
    if (shouldReduceMotion || !isMeasured) camera.moveTo(target)
    else camera.flyTo(target, stageSize)
  }

  const visibleWorld = (at: CanvasCamera) =>
    computeVisibleWorldRect({ container: stageSize, panX: at.x, panY: at.y, zoom: at.zoom })

  const frameCard = (node: PositionedCard) =>
    frameRect(node, { stage: stageSize, insets: cardInsets(insets, stageSize, coveredWidth), maxZoom: CARD_ZOOM })

  const frameUse = (area: Rect) => frameRect(area, { stage: stageSize, insets: cardInsets(insets, stageSize, coveredWidth), maxZoom: FIT_ZOOM })

  const frameArea = (area: Rect) => frameRect(area, { stage: stageSize, insets, maxZoom: FIT_ZOOM })

  const frameAll = () => frameArea(computeContentBounds(layout.lanes, layout))

  const usualSizeLayout = () => (resizedShape === cardShape ? layout : drawCanvas(usualPlan))

  const areaOf = (flowId: string | null, shown: CanvasLayout): Rect =>
    shown.lanes.find((lane) => lane.flowId === flowId) ?? computeContentBounds(shown.lanes, shown)

  const firstNodeOf = (flowId: string | null) => layout.nodes.find((node) => flowId === null || node.flowId === flowId)

  const showFirst = (opened: CanvasCamera, flowId: string | null): CanvasCamera => {
    const first = firstNodeOf(flowId)
    return first && resizedShape !== cardShape ? showItem(opened, first, { stage: stageSize, insets }) : opened
  }

  const frameAtUsualZoom = (area: Rect, zoom: number, flowId: string | null) =>
    showFirst(frameFromStart(area, zoom, { stage: stageSize, insets }), flowId)

  const frameStart = (flowId: string | null): CanvasCamera => {
    const area = areaOf(flowId, layout)
    const first = firstNodeOf(flowId)
    const whole = resizedShape === cardShape ? frameArea(area) : frameAtUsualZoom(area, frameArea(areaOf(flowId, usualSizeLayout())).zoom, flowId)
    const isReadable = !isReader || stageSize.width >= PHONE_MAX_STAGE_WIDTH || whole.zoom >= READER_READABLE_ZOOM
    if (isReadable || !first) return whole
    const middle = (insets.top + stageSize.height - insets.bottom) / 2
    const [atMiddle, atAreaTop, atCardTop] = [
      middle - (first.y + first.height / 2) * PHONE_START_ZOOM,
      insets.top - area.y * PHONE_START_ZOOM,
      insets.top - first.y * PHONE_START_ZOOM,
    ]
    const y = Math.min(atMiddle, atAreaTop)
    return {
      zoom: PHONE_START_ZOOM,
      x: insets.left - first.x * PHONE_START_ZOOM,
      y: resizedShape === cardShape ? y : Math.max(atCardTop, y),
    }
  }

  const frameFirstCard = () => frameStart(null)

  const openingCamera = (): CanvasCamera => {
    if (isReader) return frameFirstCard()
    const bounds = computeContentBounds(layout.lanes, layout)
    const usualBounds = areaOf(null, usualSizeLayout())
    const { kind, zoom } = chooseOpeningView(usualBounds, areaInside(stageSize, insets), cardShape.width, direction)
    if (kind === 'whole') return resizedShape === cardShape ? frameAll() : frameAtUsualZoom(bounds, zoom, null)
    return showFirst({ zoom, x: insets.left - bounds.x * zoom, y: insets.top - bounds.y * zoom }, null)
  }

  const pickCard = (index: number) => {
    const card = cards[index]
    if (!card) return
    arranging.clearGathered()
    setPlace({ flowId: card.node.flowId, cardKey: card.key })
    travelTo(frameCard(card.node))
  }

  const fitAll = () => {
    const whole = frameAll()
    fittedCamera.current = whole
    travelTo(whole)
  }

  const showStart = () => {
    const start = frameFirstCard()
    fittedCamera.current = isSameCamera(start, frameAll()) ? start : null
    travelTo(start)
  }

  const refitUntouched = () => {
    if (fittedCamera.current && isSameCamera(camera.destination(), fittedCamera.current)) fitAll()
  }

  const leaveFocus = () => {
    if (!focusSession) return
    setFocusSession(null)
    if (focusSession.layout === layout) travelTo(focusSession.returnTo)
  }

  const toggleFocus = () => {
    if (isFocusMode) {
      leaveFocus()
      return
    }
    const index = currentIndex >= 0 ? currentIndex : nearestCardIndex(cards, visibleWorld(camera.get()))
    if (index < 0) return
    setFocusSession({ returnTo: camera.destination(), layout })
    pickCard(index)
  }

  const zoomBy = (step: number) => {
    const from = camera.destination()
    camera.moveTo(zoomAt(from, from.zoom * step, { x: stageSize.width / 2, y: stageSize.height / 2 }))
  }

  const zoomTo = (zoom: number) => {
    const from = camera.destination()
    const anchor = { x: stageSize.width / 2, y: stageSize.height / 2 }
    travelTo(zoomAt(from, zoom - from.zoom, anchor))
  }

  const selectFlow = (flowId: string) => {
    setFocusSession(null)
    const lane = layout.lanes.find((candidate) => candidate.flowId === flowId)
    if (flowId === ALL_FLOWS && selectedFlowId === ALL_FLOWS) {
      setPlace(null)
      fitAll()
    } else if (lane) {
      setPlace({ flowId, cardKey: null })
      travelTo(frameStart(flowId))
    } else {
      onSelectFlow(flowId)
    }
  }

  const openUse = (target: UseRef) => {
    const useKey = useKeyOf(target)
    const reusedFlow = layout.uses.find(({ key }) => key === useKey)
    if (!reusedFlow) {
      selectFlow(target.flowId)
      return
    }
    setFocusSession(null)
    setPlace({ flowId: target.flowId, cardKey: null })
    travelTo(frameArea(reusedFlow))
  }
  const latestLinks = useLatest({ selectFlow, openUse })
  const openLinkedFlow = useCallback((flowId: string) => latestLinks.current.selectFlow(flowId), [latestLinks])
  const openLinkedUse = useCallback((target: UseRef) => latestLinks.current.openUse(target), [latestLinks])

  const openCard = useCallback(
    (flowId: string, cardId: string, usedAt?: UseRef) => {
      cardOpenedHere.current = cardId
      setFocusSession((session) => (usedAt ? null : session))
      setPlace(
        usedAt
          ? { flowId: usedAt.flowId, cardKey: null, reused: { useKey: useKeyOf(usedAt), cardId } }
          : { flowId, cardKey: cardKey(flowId, cardId) },
      )
      onSelectCard(flowId, cardId, usedAt)
    },
    [onSelectCard],
  )

  const { hoverCard: showGrip, leaveCard: hideGrip } = arranging
  const handleHoverCard = useCallback(
    (key: string) => {
      setHoveredKey(key)
      showGrip(key)
    },
    [showGrip],
  )
  const handleLeaveCard = useCallback(
    (key: string) => {
      setHoveredKey((current) => (current === key ? null : current))
      hideGrip(key)
    },
    [hideGrip],
  )

  const showTurnedCanvas = () => {
    if (replaySession) {
      cameraBeforeReplay.current = { camera: camera.destination(), stageWidth: stageSize.width }
      return
    }
    const before = cameraBeforeReplay.current
    const isSameStage = before?.stageWidth === stageSize.width
    const target = before && isSameStage ? before.camera : (currentCard ? frameCard(currentCard.node) : openingCamera())
    cameraBeforeReplay.current = null
    if (isSameCamera(target, frameAll())) fittedCamera.current = target
    camera.moveTo(target)
  }

  const refitOrKeepInPlace = (previousLayout: CanvasLayout) => {
    if (fittedCamera.current && isSameCamera(camera.destination(), fittedCamera.current)) {
      fittedCamera.current = frameAll()
      camera.moveTo(fittedCamera.current)
      return
    }
    keepInPlace(previousLayout)
  }

  const keepInPlace = (previousLayout: CanvasLayout) => {
    const from = camera.destination()
    const before = listNavigatorCards(previousLayout, visibleChanges, isDiffEnabled)
    const anchor = before.find((card) => card.key === place?.cardKey) ?? before[nearestCardIndex(before, visibleWorld(from))]
    const moved = cards.find((card) => card.key === anchor?.key)
    if (!anchor || !moved) return
    camera.moveTo({
      ...from,
      x: from.x + (anchor.node.x - moved.node.x) * from.zoom,
      y: from.y + (anchor.node.y - moved.node.y) * from.zoom,
    })
  }

  const centeredAfterResize = (from: CanvasCamera, previousLayout: CanvasLayout, held: HeldCenter | null): HeldCenter | null => {
    const spot = held && isSameCamera(held.camera, from) ? held.spot : findCenterSpot(from, stageSize, keyedItemsOf(previousLayout))
    const item = keyedItemsOf(layout).find(({ key }) => key === spot?.key)
    return spot && item ? { spot, camera: keepSpotCentered(from.zoom, spot, item, stageSize) } : null
  }

  const keepCenter = (previousLayout: CanvasLayout) => {
    const from = camera.destination()
    heldCenter.current = centeredAfterResize(from, previousLayout, heldCenter.current)
    fittedCamera.current = null
    cameraBeforeReplay.current = null
    if (cameraAfterReplay.current) cameraAfterReplay.current = centeredAfterResize(cameraAfterReplay.current, previousLayout, null)?.camera ?? null
    if (heldCenter.current) camera.moveTo(heldCenter.current.camera)
  }

  const keepAtSpot = ({ key, x, y }: HeldSpot) => {
    const item = listPlaced(layout).find(({ flowId, id }) => cardKey(flowId, id) === key)
    const from = camera.get()
    if (item) camera.moveTo({ ...from, x: x - item.x * from.zoom, y: y - item.y * from.zoom })
  }

  const isOnCanvas = ({ flowId, cardKey: key, reused }: CanvasPlace) => {
    if (reused) return layout.uses.some((place) => place.key === reused.useKey)
    return key ? cards.some((card) => card.key === key) : layout.lanes.some((lane) => lane.flowId === flowId)
  }

  const showChangedCanvas = () => {
    if (!isMeasured) return
    const previous = shownCanvas.current
    shownCanvas.current = { layout, arranged, nameArea, direction, selectedFlowId, selectedCardId, selectedUseKey, cardRequest, language, imagePercent }
    const wasOpenedHere = cardOpenedHere.current === selectedCardId
    cardOpenedHere.current = null
    const isOtherSelection = selectedCardId !== previous?.selectedCardId || selectedUseKey !== previous?.selectedUseKey
    const isNewSelection = selectedCardId !== null && isOtherSelection
    const selectedPlace = isNewSelection && !wasOpenedHere ? layout.uses.find(({ key }) => key === selectedUseKey) : undefined
    const selectedIndex = cards.findIndex((card) => card.node.card.id === selectedCardId)
    const selected = isNewSelection && !wasOpenedHere && !selectedPlace ? cards[selectedIndex] : undefined

    if (selectedPlace && selectedCardId) {
      setPlace({ flowId: selectedPlace.flowId, cardKey: null, reused: { useKey: selectedPlace.key, cardId: selectedCardId } })
    }
    if (!previous) {
      const opening = selectedPlace ? frameUse(selectedPlace) : selected ? frameCard(selected.node) : openingCamera()
      if (isSameCamera(opening, frameAll())) fittedCamera.current = opening
      camera.moveTo(opening)
      if (selected) setPlace({ flowId: selected.node.flowId, cardKey: selected.key })
      return
    }
    if (selectedPlace) {
      travelTo(frameUse(selectedPlace))
      return
    }
    if (selected) {
      pickCard(selectedIndex)
      return
    }
    if (cardRequest && cardRequest !== previous.cardRequest) {
      pickCard(cards.findIndex((card) => card.node.card.id === cardRequest.cardId))
      return
    }
    if (selectedFlowId !== previous.selectedFlowId) {
      setFocusSession(null)
      setPlace(null)
      arranging.clearGathered()
      showStart()
      return
    }
    if (layout === previous.layout) return
    if (imagePercent !== previous.imagePercent) {
      keepCenter(previous.layout)
      return
    }
    heldCenter.current = null
    if (place && !isOnCanvas(place)) {
      setFocusSession(null)
      setPlace(null)
    }
    if (direction !== previous.direction) {
      showTurnedCanvas()
      return
    }
    const spot = arranging.takeHeldSpot()
    if (spot) {
      keepAtSpot(spot)
      return
    }
    if (arranged !== previous.arranged) refitOrKeepInPlace(previous.layout)
    else if (language !== previous.language) keepInPlace(previous.layout)
    else if (nameArea !== previous.nameArea) refitOrKeepInPlace(previous.layout)
    if (!hasVisibleCard(layout, visibleWorld(camera.destination()))) fitAll()
  }
  const showLatestCanvas = useLatest(showChangedCanvas)

  useLayoutEffect(() => {
    showLatestCanvas.current()
  }, [showLatestCanvas, isMeasured, layout, selectedFlowId, selectedCardId, selectedUseKey, cardRequest])

  const settleLatest = useLatest(arranging.settle)
  useLayoutEffect(() => settleLatest.current(), [settleLatest, layout, moving])

  const isPicking = picking !== null
  const refitLatest = useLatest(refitUntouched)
  useLayoutEffect(() => refitLatest.current(), [refitLatest, isPicking])

  const runShortcut = (shortcut: CanvasShortcut): boolean => {
    switch (shortcut) {
      case 'previous-card':
      case 'next-card': {
        const next = stepIndex(currentIndex, shortcut === 'next-card' ? 1 : -1, cards.length, besideIndex)
        if (next !== currentIndex) pickCard(next)
        return true
      }
      case 'toggle-focus':
        toggleFocus()
        return true
      case 'fit-all':
        fitAll()
        return true
      case 'zoom-in':
        zoomBy(BUTTON_ZOOM_STEP)
        return true
      case 'zoom-out':
        zoomBy(-BUTTON_ZOOM_STEP)
        return true
      case 'escape':
        if (arranging.clearGathered()) return true
        if (isFocusMode) leaveFocus()
        else if (place) setPlace(null)
        else return false
        return true
    }
  }
  const runLatestShortcut = useLatest(runShortcut)

  const releaseReplayCamera = useReplayCamera({
    player: isMeasured ? player : null,
    track,
    framing,
    camera,
    returnTo: cameraAfterReplay,
    ease: replayEase,
    isInstant: shouldReduceMotion || isPresenting,
  })
  useReplayFocus(stageRef, player, track, replayEase)
  const boardReplay = useMemo(
    () =>
      replaySession && track && framing
        ? {
            stops: track.cardKeys,
            trail: <ReplayTrail session={replaySession} track={track} framing={framing} ease={replayEase} layout={layout} />,
          }
        : null,
    [replaySession, track, framing, replayEase, layout],
  )

  useEffect(() => {
    if (!areShortcutsEnabled || replaySession || moving) return
    const handleKeyDown = (event: KeyboardEvent) => {
      const stage = stageRef.current
      const shortcut = resolveCanvasShortcut(event)
      if (!stage || !shortcut) return
      const viewer = stage.closest('[data-featuremap-viewer]') ?? stage
      if (!acceptsCanvasShortcut(event.target, viewer)) return
      if (runLatestShortcut.current(shortcut)) event.preventDefault()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [areShortcutsEnabled, replaySession, moving, runLatestShortcut, stageRef])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      releaseReplayCamera()
      const from = camera.get()
      if (event.ctrlKey || event.metaKey) {
        const box = stage.getBoundingClientRect()
        const anchor = { x: event.clientX - box.left, y: event.clientY - box.top }
        const step = event.deltaY < 0 ? WHEEL_ZOOM_STEP : -WHEEL_ZOOM_STEP
        camera.moveTo(zoomAt(from, from.zoom * step, anchor))
        return
      }
      camera.moveTo({ ...from, x: from.x - event.deltaX * 0.65, y: from.y - event.deltaY * 0.65 })
    }
    stage.addEventListener('wheel', handleWheel, { passive: false })
    return () => stage.removeEventListener('wheel', handleWheel)
  }, [camera, stageRef, releaseReplayCamera])

  const startDragging = ({ currentTarget, pointerId }: PointerEvent<HTMLElement>) => {
    setIsDragging(true)
    currentTarget.setPointerCapture(pointerId)
  }

  const endLongPress = () => {
    clearTimeout(longPress.current?.timer)
    longPress.current = null
  }
  useEffect(() => endLongPress, [])

  const startLongPress = ({ clientX, clientY }: PointerEvent<HTMLElement>) => {
    endLongPress()
    const timer = setTimeout(() => {
      longPress.current = null
      if (!arranging.selectAt({ clientX, clientY })) return
      isClickSpent.current = true
      dragOrigin.current = null
    }, LONG_PRESS_MS)
    longPress.current = { timer, x: clientX, y: clientY }
  }

  const handlePointerDown = (event: PointerEvent<HTMLElement>) => {
    const target = event.target as Element
    isClickSpent.current = false
    if (dragOrigin.current) endLongPress()
    if (dragOrigin.current || event.button !== 0 || !event.currentTarget.contains(target)) return
    const isOnCard = target.closest(CARD_SELECTOR) !== null
    if (target.closest('[data-canvas-ui="true"]')) return
    if (!isOnCard && arranging.startArea(event)) return
    camera.stop()
    releaseReplayCamera()
    const { x, y } = camera.get()
    dragOrigin.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, panX: x, panY: y }
    if (!isOnCard) startDragging(event)
    else if (event.pointerType === 'touch' && canArrange && !isReadingCard) startLongPress(event)
  }

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    if (arranging.moveArea(event)) return
    const press = longPress.current
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS_SLOP) endLongPress()
    const start = dragOrigin.current
    if (!start || start.pointerId !== event.pointerId) return
    if (!isDragging) {
      if (event.buttons === 0) {
        dragOrigin.current = null
        return
      }
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < CLICK_SLOP) return
      startDragging(event)
    }
    camera.moveTo({
      ...camera.get(),
      x: start.panX + (event.clientX - start.x),
      y: start.panY + (event.clientY - start.y),
    })
  }

  const handlePointerUp = (event: PointerEvent<HTMLElement>) => {
    endLongPress()
    if (arranging.endArea(event)) return
    const start = dragOrigin.current
    if (!start || start.pointerId !== event.pointerId) return
    dragOrigin.current = null
    setIsDragging(false)
    if (!isDragging) return
    if (isFocusMode || event.type === 'pointercancel') return
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < CLICK_SLOP) {
      setPlace(null)
      arranging.clearGathered()
    }
  }

  const hasFlowChoice = !isReader || allFlows.length + storyFlows.length > 1
  const hoveredNode =
    hoveredKey && !isReader && !moving && !arranging.isGathering && !replaySession && !selectedCardId && !isDragging && !isMinimapDragging
      ? cards.find((card) => card.key === hoveredKey)?.node
      : undefined

  return (
    <main
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClickCapture={(event) => {
        if (!isClickSpent.current) return
        isClickSpent.current = false
        event.stopPropagation()
        event.preventDefault()
      }}
      onContextMenu={(event) => {
        if (isClickSpent.current || longPress.current) event.preventDefault()
      }}
      className={cn(
        'relative min-w-0 flex-1 touch-pinch-zoom overflow-clip select-none [-webkit-touch-callout:none]',
        isDragging || moving ? 'cursor-grabbing' : 'cursor-grab',
      )}
    >
      <CanvasDots camera={camera} />
      <CanvasWorld camera={camera} layout={layout}>
        <CanvasBoard
          meta={meta}
          layout={layout}
          storyFlow={storyFlow}
          cardChangesByKey={visibleChanges}
          useChangesByKey={visibleUseChanges}
          hostFlows={allFlows}
          currentKey={replayLayer ? replayCardKey : arranging.isGathering ? null : (currentCard?.key ?? place?.reused?.useKey ?? null)}
          currentReusedCardId={place?.reused?.cardId ?? null}
          isSpotlit={isFocusMode}
          replay={boardReplay}
          describedKey={hoveredNode ? hoveredKey : null}
          popoverId={popoverId}
          picking={picking}
          movedKeys={places.movedKeys}
          arranging={arranging.board}
          flowImages={boardFlowImages}
          resolveImageUrl={resolveImageUrl}
          onHoverCard={handleHoverCard}
          onLeaveCard={handleLeaveCard}
          onSelectCard={openCard}
          onOpenFlow={openLinkedFlow}
          onOpenUse={openLinkedUse}
        />
        {arranging.preview}
        {replayLayer && <ReplayDot {...replayLayer} />}
      </CanvasWorld>

      {isReadyToDraw && cards.length === 0 && layout.uses.length === 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <NoScreens isEmpty={allFlows.every((flow) => (selectedFlowId !== ALL_FLOWS && flow.id !== selectedFlowId) || (flow.cards.length === 0 && !flow.uses?.length))} />
        </div>
      )}

      {replayLayer && (
        <>
          <ReplayScreen
            key={replayLayer.session.replay.id}
            {...replayLayer}
            meta={meta}
            camera={camera}
            resolveImageUrl={resolveImageUrl}
            onReady={onReplayReady}
          />
          <ReplayBar
            session={replayLayer.session}
            areShortcutsEnabled={areShortcutsEnabled}
            isPresenting={isPresenting}
            onClose={onCloseReplay}
          />
        </>
      )}

      {!replayLayer && (
        <>
          <div
            data-canvas-ui="true"
            className="pointer-events-none absolute inset-x-4 top-3.5 z-20 flex justify-center @min-[900px]:inset-x-[330px]"
          >
            {arranging.gatherBar}
            {!arranging.isGathering && hasFlowChoice && (
              <CanvasLocation
                meta={meta}
                flows={flowSummaries}
                storyFlows={storySummaries}
                totalCards={allFlows.reduce((sum, flow) => sum + flow.cards.length, 0)}
                currentFlowId={currentFlowId}
                currentCard={currentCard?.node.card}
                resolveImageUrl={resolveImageUrl}
                onSelectFlow={selectFlow}
              />
            )}
          </div>
          {isDiffEnabled && <DiffLegend summary={diffSummary} />}

          {hasMinimap && (
            <CanvasMinimap
              layout={layout}
              cardChangesByKey={visibleChanges}
              camera={camera}
              stageSize={stageSize}
              onDragChange={setIsMinimapDragging}
            />
          )}

          <CanvasNavigator
            meta={meta}
            cards={cards}
            currentIndex={currentIndex}
            besideIndex={besideIndex}
            pickedKeys={picking?.numberByKey}
            isFocusMode={isFocusMode}
            camera={camera}
            resolveImageUrl={resolveImageUrl}
            onPick={pickCard}
            onFit={fitAll}
            onToggleFocus={toggleFocus}
            onZoomIn={() => zoomBy(BUTTON_ZOOM_STEP)}
            onZoomOut={() => zoomBy(-BUTTON_ZOOM_STEP)}
            onZoomTo={zoomTo}
          >
            {canArrange && !isReadingCard && movedCount > 0 && (
              <OriginalPlacesButton count={movedCount} place={resetPlace} onReset={() => places.reset(selectedFlowId === ALL_FLOWS ? null : selectedFlowId)} />
            )}
          </CanvasNavigator>
          <FlowImageToast notice={flowImage.notice} onDismiss={flowImage.dismissNotice} />
          {canArrange && <PlacesNoticeToast notice={flowImage.notice ? null : places.notice} onUndo={places.undoReset} onDismiss={places.dismissNotice} />}
        </>
      )}

      {arranging.overlay}
      {hoveredNode && (
        <HoveredCardPopover id={popoverId} meta={meta} node={hoveredNode} layout={layout} camera={camera} stageSize={stageSize} />
      )}
      {flowImage.sheet && (
        <FlowImageSheet
          {...flowImage.sheet}
          board={{ meta, storyFlow, cardChangesByKey: visibleChanges, useChangesByKey: visibleUseChanges, resolveImageUrl }}
          language={language}
        />
      )}
    </main>
  )
}

function CanvasDots({ camera }: { camera: CameraController }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const paint = () => {
      const { x, y, zoom } = camera.get()
      const style = ref.current?.style
      style?.setProperty('--fm-dot-x', `${x}px`)
      style?.setProperty('--fm-dot-y', `${y}px`)
      style?.setProperty('--fm-dot-size', `${dotGapOnScreen(zoom)}px`)
    }
    paint()
    return camera.subscribe(paint)
  }, [camera])
  return <div ref={ref} aria-hidden className="fm-dot-canvas pointer-events-none absolute inset-0" />
}

function zoomLevel(zoom: number): 'near' | 'mid' | 'far' | 'tiny' | 'micro' {
  if (zoom >= 0.8) return 'near'
  if (zoom >= SMALL_ZOOM) return 'mid'
  if (zoom >= TINY_ZOOM) return 'far'
  return zoom >= 0.32 ? 'tiny' : 'micro'
}

function CanvasWorld({
  camera,
  layout,
  children,
}: {
  camera: CameraController
  layout: CanvasLayout
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    let paintedZoom: number | null = null
    const paintZoom = (world: HTMLElement, zoom: number) => {
      const level = zoomLevel(zoom)
      if (world.dataset.zoom !== level) world.dataset.zoom = level
      const labelScale = labelScaleAt(zoom).toFixed(3)
      for (const lines of world.querySelectorAll<HTMLElement>('[data-lines]')) {
        if (lines.style.getPropertyValue('--fm-label-scale') !== labelScale) lines.style.setProperty('--fm-label-scale', labelScale)
      }
      world.toggleAttribute('data-small', zoom < SMALL_ZOOM)
      paintedZoom = zoom
    }
    const paint = () => {
      const world = ref.current
      if (!world) return
      const { x, y, zoom } = camera.get()
      if (zoom !== paintedZoom) paintZoom(world, zoom)
      world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`
    }
    paint()
    return camera.subscribe(paint)
  }, [camera, children])
  const size: CSSProperties = { width: layout.width, height: layout.height }
  return (
    <div ref={ref} className="fm-world fm-live group/world relative origin-top-left" style={size}>
      {children}
    </div>
  )
}

const LEGEND_ITEMS = [
  { type: 'added', dot: 'bg-emerald-500' },
  { type: 'changed', dot: 'bg-amber-500' },
  { type: 'removed', dot: 'bg-rose-500' },
] as const

function DiffLegend({ summary }: { summary: DiffSummary }) {
  const t = useViewerText()
  return (
    <div
      data-canvas-ui="true"
      className="pointer-events-none absolute inset-x-4 top-[58px] z-10 flex justify-center @min-[900px]:top-3.5 @min-[900px]:right-auto"
    >
      <div className="glass inline-flex h-9 items-center gap-3 rounded-xl px-3 text-xs font-medium whitespace-nowrap text-secondary-foreground tabular-nums">
        {LEGEND_ITEMS.map(({ type, dot }) => (
          <span key={type} className="inline-flex items-center gap-1.5">
            <span className={cn('size-2 rounded-full', dot)} />
            {t(type)} ({summary.cards[type]})
          </span>
        ))}
      </div>
    </div>
  )
}

function listLeavingLines({ edges, nodes, uses }: CanvasLayout, { flowId, card }: PositionedCard): LeavingLine[] {
  const titleOf = (cardId: string) => uses.find(({ key }) => key === cardKey(flowId, cardId))?.source.title ?? (nodes.find((node) => node.flowId === flowId && node.card.id === cardId) ?? nodes.find((node) => node.card.id === cardId))?.card.title
  return edges.flatMap(({ key, flowId: edgeFlowId, from, to, label, diffType }) =>
    edgeFlowId === flowId && from === card.id && label && diffType !== 'removed' ? [{ key, label, target: titleOf(to) ?? to }] : [],
  )
}

function HoveredCardPopover({
  id,
  meta,
  node,
  layout,
  camera,
  stageSize,
}: {
  id: string
  meta: Meta
  node: PositionedCard
  layout: CanvasLayout
  camera: CameraController
  stageSize: Size
}) {
  const { x, y, zoom } = useCameraValue(camera, (current) => current)
  const leavingLines = useMemo(() => listLeavingLines(layout, node), [layout, node])
  if (camera.isFlying()) return null
  return (
    <CardConditionsPopover
      id={id}
      meta={meta}
      card={node.card}
      leavingLines={leavingLines}
      stage={stageSize}
      anchor={{ x: x + node.x * zoom, y: y + node.y * zoom, width: node.width * zoom, height: node.height * zoom }}
    />
  )
}
