import type { Meta } from '@featuremap/schema/browser'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { CardGrip, type GripTone } from '../../components/CardGrip'
import type { BoardArranging } from '../../components/CanvasBoard'
import { GatherBar } from '../../components/GatherBar'
import { MovePreview } from '../../components/MovePreview'
import type { CanvasLayout } from '../../model/canvas-layout'
import type { MovePlan } from '../../model/card-places'
import type { Rect, Size } from '../../model/minimap'
import {
  hasPoint,
  listPlaced,
  pickFlowCards,
  rectBetween,
  toScreen,
  toWorld,
  unionOf,
  type CardGroup,
  type MovingCards,
  type PlacedOnCanvas,
} from '../../model/moving-cards'
import type { Point } from '../../model/rounded-path'
import { cardKey } from '../../model/versions'
import { pointInside } from '../touch'
import type { CameraController } from './use-canvas-camera'
import type { CardPlaces } from './use-card-places'
import { findItemElements, useCardMoving } from './use-card-moving'
import { useViewerText } from './use-viewer-text'

interface ArrangingOptions {
  canArrange: boolean
  hasGrips: boolean
  meta: Meta
  layout: CanvasLayout
  camera: CameraController
  stageRef: RefObject<HTMLElement | null>
  stageSize: Size
  topEdge: number
  places: CardPlaces
  moving: MovingCards | null
  selectedKey: string | null
  isInstant: boolean
  resolveImageUrl?: (path: string) => string
  onMovingChange: (moving: MovingCards | null) => void
  onSelect: (key: string | null) => void
}

export interface HeldSpot extends Point {
  key: string
}

interface Gathered {
  flowId: string | null
  ids: readonly string[]
}

interface Arranging {
  board: BoardArranging | null
  isGathering: boolean
  preview: ReactNode
  gatherBar: ReactNode
  overlay: ReactNode
  hoverCard: (key: string) => void
  leaveCard: (key: string) => void
  clearGathered: () => boolean
  selectAt: (clientPoint: { clientX: number; clientY: number }) => boolean
  startArea: (event: PointerEvent<HTMLElement>) => boolean
  moveArea: (event: PointerEvent<HTMLElement>) => boolean
  endArea: (event: PointerEvent<HTMLElement>) => boolean
  takeHeldSpot: () => HeldSpot | null
  settle: () => void
}

const NOTHING_GATHERED: Gathered = { flowId: null, ids: [] }
const NO_KEYS: ReadonlySet<string> = new Set()
const GRIP_LINGER_MS = 220
const SETTLE_MS = 200
const SETTLE_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'

const keyOf = ({ flowId, id }: PlacedOnCanvas) => cardKey(flowId, id)

function toggleIn({ flowId, ids }: Gathered, item: PlacedOnCanvas): Gathered {
  const next = ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id]
  return next.length > 0 ? { flowId: flowId ?? item.flowId, ids: next } : NOTHING_GATHERED
}

export function useArranging({
  canArrange,
  hasGrips,
  meta,
  layout,
  camera,
  stageRef,
  stageSize,
  topEdge,
  places,
  moving,
  selectedKey,
  isInstant,
  resolveImageUrl,
  onMovingChange,
  onSelect,
}: ArrangingOptions): Arranging {
  const t = useViewerText()
  const [wantedGathered, setGathered] = useState<Gathered | null>(null)
  const [isOtherFlowPressed, setOtherFlowPressed] = useState(false)
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const lingering = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hovered = useRef<string | null>(null)
  const heldSpot = useRef<HeldSpot | null>(null)
  const settling = useRef<{ flowId: string; from: ReadonlyMap<string, Point> } | null>(null)
  const areaStart = useRef<{ pointerId: number; at: Point } | null>(null)
  const areaBox = useRef<HTMLDivElement>(null)

  const itemByKey = useMemo(() => new Map(listPlaced(layout).map((item) => [keyOf(item), item])), [layout])
  const gathered = useMemo<Gathered | null>(() => {
    if (!canArrange || !wantedGathered) return null
    const { flowId } = wantedGathered
    const ids = flowId === null ? [] : wantedGathered.ids.filter((id) => itemByKey.has(cardKey(flowId, id)))
    return ids.length > 0 ? { flowId, ids } : NOTHING_GATHERED
  }, [canArrange, wantedGathered, itemByKey])

  useEffect(() => {
    if (!canArrange) setGathered(null)
  }, [canArrange])
  useEffect(() => () => clearTimeout(lingering.current), [])

  const hoverCard = useCallback((key: string) => {
    clearTimeout(lingering.current)
    hovered.current = key
    setHoveredKey(key)
  }, [])
  const leaveCard = useCallback((key: string) => {
    if (hovered.current !== key) return
    clearTimeout(lingering.current)
    lingering.current = setTimeout(() => setHoveredKey(null), GRIP_LINGER_MS)
  }, [])

  const gather = (key: string) => {
    const item = itemByKey.get(key)
    if (!item) return
    const isOtherFlow = gathered !== null && gathered.flowId !== null && gathered.flowId !== item.flowId
    setOtherFlowPressed(isOtherFlow)
    if (isOtherFlow) return
    const selected = selectedKey === null ? undefined : itemByKey.get(selectedKey)
    const isWithSelected = selected?.flowId === item.flowId && selected.id !== item.id
    setGathered(toggleIn(gathered ?? (isWithSelected ? { flowId: item.flowId, ids: [selected.id] } : NOTHING_GATHERED), item))
    onSelect(null)
  }

  const clearGathered = () => {
    setOtherFlowPressed(false)
    if (!gathered) return false
    setGathered(null)
    return true
  }

  const screenOf = (point: Point) => toScreen(point, camera.get())
  const holdAt = ({ flowId, leadId }: CardGroup, rect: Rect) => {
    heldSpot.current = { key: cardKey(flowId, leadId), ...screenOf(rect) }
  }
  const titleOf = (flowId: string, id: string) => places.titles.get(cardKey(flowId, id)) ?? ''

  const describeStep = ({ flowId, leadId }: MovingCards, { moved, displaced }: MovePlan): string => {
    const cell = moved.get(leadId)
    const current = [...(places.byFlow.get(flowId)?.current.values() ?? [])]
    if (!cell || current.length === 0) return ''
    const isDownward = layout.cells.find((cells) => cells.flowId === flowId)?.isDownward ?? false
    const across = ({ col, row }: { col: number; row: number }) => (isDownward ? { x: row, y: col } : { x: col, y: row })
    const at = across(cell)
    const [xs, ys] = [current.map((other) => across(other).x), current.map((other) => across(other).y)]
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const sides = [
      ...(at.x < left ? [t('moveNewLeft')] : at.x > right ? [t('moveNewRight')] : []),
      ...(at.y < top ? [t('moveNewTop')] : at.y > bottom ? [t('moveNewBottom')] : []),
    ]
    const titles = [...displaced.keys()].map((id) => titleOf(flowId, id)).join(', ')
    return [...(sides.length > 0 ? sides : [t('moveAt', { x: at.x - left + 1, y: at.y - top + 1 })]), ...(titles ? [t('moveMakesRoom', { titles })] : [])].join(' ')
  }

  const { progress, gripEvents } = useCardMoving({
    moving,
    canMove: canArrange,
    layout,
    camera,
    stageRef,
    stageSize,
    placesOf: useCallback((flowId: string) => places.byFlow.get(flowId), [places.byFlow]),
    onLift: (next, home) => {
      if (next.isRedrawn) holdAt(next, home)
      if (!gathered) onSelect(cardKey(next.flowId, next.leadId))
      if (next.by === 'keyboard') setAnnouncement(t('moveStarted', { title: titleOf(next.flowId, next.leadId) }))
      onMovingChange(next)
    },
    onStep: (current, plan) => {
      if (current.by === 'keyboard') setAnnouncement(describeStep(current, plan))
    },
    onDrop: (current, plan, landing) => {
      rememberPlaces(current, plan)
      holdAt(current, landing)
      setAnnouncement(`${t('moveDropped')} ${describeStep(current, plan)}`)
      places.move(current.flowId, plan)
      onMovingChange(null)
    },
    onCancel: (current, home) => {
      rememberPlaces(current)
      if (home && current.isRedrawn) holdAt(current, home)
      setAnnouncement(t('moveCancelled'))
      onMovingChange(null)
    },
  })

  const rememberPlaces = ({ flowId, ids }: MovingCards, plan?: MovePlan) => {
    const { offset } = progress.get()
    const from = new Map<string, Point>()
    for (const id of [...ids, ...(plan?.displaced.keys() ?? [])]) {
      const item = itemByKey.get(cardKey(flowId, id))
      if (item) from.set(id, screenOf(ids.includes(id) ? { x: item.x + offset.x, y: item.y + offset.y } : item))
    }
    settling.current = { flowId, from }
  }

  const settle = () => {
    const last = settling.current
    settling.current = null
    if (!last || moving || isInstant) return
    const { zoom } = camera.get()
    for (const element of findItemElements(stageRef.current, last.flowId, new Set(last.from.keys()))) {
      const from = last.from.get(element.dataset.item ?? '')
      const item = itemByKey.get(cardKey(last.flowId, element.dataset.item ?? ''))
      if (!from || !item) continue
      const to = screenOf(item)
      const start = `${(from.x - to.x) / zoom}px ${(from.y - to.y) / zoom}px`
      element.animate?.([{ translate: start }, { translate: '0px 0px' }], { duration: SETTLE_MS, easing: SETTLE_EASE })
    }
  }

  const selectAt = (clientPoint: { clientX: number; clientY: number }) => {
    if (!canArrange || gathered) return false
    const world = toWorld(pointInside(stageRef.current, clientPoint), camera.get())
    const item = [...itemByKey.values()].find((candidate) => hasPoint(candidate, world))
    if (item) onSelect(keyOf(item))
    return item !== undefined
  }

  const paintArea = (area: Rect | null) => {
    const box = areaBox.current
    if (!box) return
    box.hidden = area === null
    if (area) Object.assign(box.style, { left: `${area.x}px`, top: `${area.y}px`, width: `${area.width}px`, height: `${area.height}px` })
  }
  const startArea = (event: PointerEvent<HTMLElement>) => {
    if (!canArrange || !event.shiftKey || event.pointerType === 'touch') return false
    event.currentTarget.setPointerCapture(event.pointerId)
    areaStart.current = { pointerId: event.pointerId, at: pointInside(stageRef.current, event) }
    return true
  }
  const areaOf = (event: PointerEvent<HTMLElement>) =>
    areaStart.current?.pointerId === event.pointerId ? rectBetween(areaStart.current.at, pointInside(stageRef.current, event)) : null
  const moveArea = (event: PointerEvent<HTMLElement>) => {
    const area = areaOf(event)
    if (area) paintArea(area)
    return area !== null
  }
  const endArea = (event: PointerEvent<HTMLElement>) => {
    const area = areaOf(event)
    if (!area) return false
    areaStart.current = null
    paintArea(null)
    if (event.type === 'pointercancel') return true
    const start = toWorld(area, camera.get())
    const { zoom } = camera.get()
    const worldArea = { ...start, width: area.width / zoom, height: area.height / zoom }
    const hits = pickFlowCards([...itemByKey.values()], worldArea, gathered?.flowId ?? null)
    if (!hits) return true
    setGathered({ flowId: hits.flowId, ids: [...new Set([...(gathered?.ids ?? []), ...hits.ids])] })
    setOtherFlowPressed(false)
    onSelect(null)
    return true
  }

  const latest = useRef({ gather, onSelect })
  useLayoutEffect(() => {
    latest.current = { gather, onSelect }
  })

  const gatherLatest = useCallback((key: string) => latest.current.gather(key), [])
  const selectLatest = useCallback((key: string) => latest.current.onSelect(key), [])

  const board = useMemo<BoardArranging | null>(() => {
    if (!canArrange) return null
    const gripFor = (group: CardGroup, tone: GripTone): Array<[string, ReactNode]> => {
      const areas = group.ids.flatMap((id) => itemByKey.get(cardKey(group.flowId, id)) ?? [])
      const key = cardKey(group.flowId, group.leadId)
      if (areas.length === 0) return []
      return [
        [
          key,
          <CardGrip
            key="grip"
            group={group}
            title={itemByKey.get(key)?.title ?? ''}
            area={unionOf(areas)}
            tone={tone}
            camera={camera}
            stageSize={stageSize}
            topEdge={topEdge}
            events={gripEvents}
            onGather={() => {
              setGathered({ flowId: group.flowId, ids: [group.leadId] })
              latest.current.onSelect(null)
            }}
            onHoverChange={(isHovered) => (isHovered ? hoverCard(key) : leaveCard(key))}
          />,
        ],
      ]
    }
    const single = (key: string | null, tone: GripTone) => {
      const item = key === null ? undefined : itemByKey.get(key)
      return item ? gripFor({ flowId: item.flowId, ids: [item.id], leadId: item.id }, tone) : []
    }
    const listGrips = () => {
      if (moving) return gripFor(moving, 'moving')
      if (!hasGrips) return []
      if (gathered) return gathered.flowId !== null && gathered.ids[0] !== undefined ? gripFor({ flowId: gathered.flowId, ids: gathered.ids, leadId: gathered.ids[0] }, 'gathered') : []
      return [...(hoveredKey === selectedKey ? [] : single(hoveredKey, 'hovered')), ...single(selectedKey, 'selected')]
    }
    return {
      grips: new Map(listGrips()),
      liftedKeys: moving ? new Set(moving.ids.map((id) => cardKey(moving.flowId, id))) : NO_KEYS,
      gathered: gathered && { flowId: gathered.flowId, keys: new Set(gathered.ids.map((id) => cardKey(gathered.flowId ?? '', id))) },
      onGather: gatherLatest,
      onPressUse: selectLatest,
    }
  }, [canArrange, hasGrips, itemByKey, camera, stageSize, topEdge, gripEvents, moving, gathered, hoveredKey, selectedKey, hoverCard, leaveCard, gatherLatest, selectLatest])

  const movingPlaces = moving && places.byFlow.get(moving.flowId)
  return {
    board,
    isGathering: gathered !== null,
    preview: moving && movingPlaces && (
      <MovePreview meta={meta} moving={moving} layout={layout} places={movingPlaces} titles={places.titles} progress={progress} resolveImageUrl={resolveImageUrl} />
    ),
    gatherBar: gathered && <GatherBar count={gathered.ids.length} isOtherFlowPressed={isOtherFlowPressed} onDone={clearGathered} />,
    overlay: canArrange && (
      <>
        <div ref={areaBox} hidden aria-hidden data-gather-area="" className="pointer-events-none absolute z-10 rounded-md border border-primary bg-primary/10" />
        <div role="status" className="sr-only">
          {announcement}
        </div>
      </>
    ),
    hoverCard,
    leaveCard,
    clearGathered,
    selectAt,
    startArea,
    moveArea,
    endArea,
    takeHeldSpot: () => {
      const spot = heldSpot.current
      heldSpot.current = null
      return spot
    },
    settle,
  }
}
