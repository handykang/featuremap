import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { GRID_START, type GridPoint } from '../../model/board-plan'
import type { CanvasLayout } from '../../model/canvas-layout'
import { isSameCell, limitStep, planMove, reachableSteps, type FlowPlaces, type MovePlan } from '../../model/card-places'
import { nearestCell, rectOfCell, type LaneCells } from '../../model/lane-cells'
import type { Rect, Size } from '../../model/minimap'
import { edgePush, listPlaced, stepOfArrow, toScreen, toWorld, unionOf, type CardGroup, type MovingCards, type PlacedOnCanvas } from '../../model/moving-cards'
import type { Point } from '../../model/rounded-path'
import { capturePointer, pointInside } from '../touch'
import type { CameraController } from './use-canvas-camera'

export interface MoveProgress {
  offset: Point
  step: GridPoint
}

export interface ProgressStore {
  get: () => MoveProgress
  set: (next: MoveProgress) => void
  subscribe: (listener: () => void) => () => void
}

export interface Settling {
  flowId: string
  from: ReadonlyMap<string, Point>
}

export interface GripEvents {
  onPointerDown: (event: PointerEvent<HTMLElement>, group: CardGroup) => void
  onPointerMove: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: (event: PointerEvent<HTMLElement>) => void
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>, group: CardGroup) => void
  onBlur: () => void
}

interface CardMovingOptions {
  moving: MovingCards | null
  canMove: boolean
  layout: CanvasLayout
  camera: CameraController
  stageRef: RefObject<HTMLElement | null>
  stageSize: Size
  placesOf: (flowId: string) => FlowPlaces | undefined
  onLift: (moving: MovingCards, home: Rect) => void
  onStep: (moving: MovingCards, plan: MovePlan) => void
  onDrop: (moving: MovingCards, plan: MovePlan, landing: Rect) => void
  onCancel: (moving: MovingCards, home: Rect | null) => void
}

interface Press {
  pointerId: number
  start: Point
  at: Point
  grab: Point
  group: CardGroup
  grip: Element
}

const NO_PROGRESS: MoveProgress = { offset: { x: 0, y: 0 }, step: GRID_START }
const LIFT_SLOP = 4
const LONGEST_FRAME_SECONDS = 0.05
const VIEW_MARGIN = 72

function createProgressStore(): ProgressStore {
  let progress = NO_PROGRESS
  const listeners = new Set<() => void>()
  return {
    get: () => progress,
    set: ({ offset, step }) => {
      progress = { offset, step: isSameCell(step, progress.step) ? progress.step : step }
      listeners.forEach((listener) => listener())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export function findItemElements(root: ParentNode | null, flowId: string, ids: ReadonlySet<string>): HTMLElement[] {
  return [...(root?.querySelectorAll<HTMLElement>('[data-item]') ?? [])].filter(
    ({ dataset }) => dataset.flow === flowId && dataset.item !== undefined && ids.has(dataset.item),
  )
}

interface MoveScene {
  lead: PlacedOnCanvas
  cells: LaneCells
  places: FlowPlaces
  leadCell: GridPoint
  reach: ReturnType<typeof reachableSteps>
}

export function useCardMoving({ moving, canMove, layout, camera, stageRef, stageSize, placesOf, onLift, onStep, onDrop, onCancel }: CardMovingOptions) {
  const [progress] = useState(createProgressStore)
  const press = useRef<Press | null>(null)

  const leadOf = ({ flowId, leadId }: CardGroup) => listPlaced(layout, flowId).find(({ id }) => id === leadId)

  const sceneOf = (group: CardGroup): MoveScene | null => {
    const lead = leadOf(group)
    const cells = layout.cells.find(({ flowId }) => flowId === group.flowId)
    const places = placesOf(group.flowId)
    const leadCell = places?.current.get(group.leadId)
    return lead && cells && places && leadCell ? { lead, cells, places, leadCell, reach: reachableSteps(places.current, group.ids) } : null
  }

  const cellAfter = ({ leadCell }: MoveScene, { col, row }: GridPoint): GridPoint => ({ col: leadCell.col + col, row: leadCell.row + row })

  const setStep = (current: MovingCards, scene: MoveScene, next: MoveProgress) => {
    const isNewCell = !isSameCell(next.step, progress.get().step)
    progress.set(next)
    if (isNewCell) onStep(current, planMove(scene.places.current, current.ids, next.step))
  }

  const followPointer = () => {
    const held = press.current
    if (!held || moving?.by !== 'pointer') return
    const scene = sceneOf(moving)
    if (!scene) return
    const { lead, cells, reach, leadCell } = scene
    const at = toWorld(held.at, camera.get())
    const offset = { x: at.x - held.grab.x - lead.x, y: at.y - held.grab.y - lead.y }
    const range = { first: cellAfter(scene, reach.first), last: cellAfter(scene, reach.last) }
    const cell = nearestCell(cells, { ...lead, x: lead.x + offset.x, y: lead.y + offset.y }, range)
    setStep(moving, scene, { offset, step: { col: cell.col - leadCell.col, row: cell.row - leadCell.row } })
  }

  const stepByKey = (current: MovingCards, change: GridPoint) => {
    const scene = sceneOf(current)
    if (!scene) return
    const { lead, cells, reach } = scene
    const { step } = progress.get()
    const next = limitStep({ col: step.col + change.col, row: step.row + change.row }, reach)
    const target = rectOfCell(cells, cellAfter(scene, next), lead)
    setStep(current, scene, { offset: { x: target.x - lead.x, y: target.y - lead.y }, step: next })
    showOnStage(target)
  }

  const showOnStage = (rect: Rect) => {
    const from = camera.destination()
    const start = toScreen(rect, from)
    const shift = (at: number, size: number, length: number) =>
      at < VIEW_MARGIN ? VIEW_MARGIN - at : Math.min(0, Math.max(length - VIEW_MARGIN - at - size, VIEW_MARGIN - at))
    const dx = shift(start.x, rect.width * from.zoom, stageSize.width)
    const dy = shift(start.y, rect.height * from.zoom, stageSize.height)
    if (dx !== 0 || dy !== 0) camera.moveTo({ ...from, x: from.x + dx, y: from.y + dy })
  }

  const lift = (group: CardGroup, by: MovingCards['by']) => {
    const scene = sceneOf(group)
    if (!scene) return
    progress.set(NO_PROGRESS)
    onLift({ ...group, by, isRedrawn: scene.cells.isStaggered || listPlaced(layout, group.flowId).length < scene.places.current.size }, scene.lead)
  }

  const cancel = () => {
    press.current = null
    if (moving) onCancel(moving, leadOf(moving) ?? null)
  }

  const drop = () => {
    if (!moving) return
    const scene = sceneOf(moving)
    const { step } = progress.get()
    if (!scene || isSameCell(step, GRID_START)) {
      cancel()
      return
    }
    press.current = null
    onDrop(moving, planMove(scene.places.current, moving.ids, step), rectOfCell(scene.cells, cellAfter(scene, step), scene.lead))
  }

  const events: GripEvents = {
    onPointerDown: (event, group) => {
      if (event.button !== 0 || press.current?.grip.isConnected || moving) return
      const lead = leadOf(group)
      if (!lead) return
      event.stopPropagation()
      camera.stop()
      const at = pointInside(stageRef.current, event)
      const world = toWorld(at, camera.get())
      press.current = { pointerId: event.pointerId, start: at, at, grab: { x: world.x - lead.x, y: world.y - lead.y }, group, grip: event.currentTarget }
      capturePointer(event.currentTarget, event.pointerId)
    },
    onPointerMove: (event) => {
      const held = press.current
      if (!held || held.pointerId !== event.pointerId) return
      held.at = pointInside(stageRef.current, event)
      if (moving) followPointer()
      else if (Math.hypot(held.at.x - held.start.x, held.at.y - held.start.y) >= LIFT_SLOP) lift(held.group, 'pointer')
    },
    onPointerUp: (event) => {
      if (press.current?.pointerId !== event.pointerId) return
      if (moving) drop()
      else press.current = null
    },
    onPointerCancel: (event) => {
      if (press.current?.pointerId === event.pointerId) cancel()
    },
    onKeyDown: (event, group) => {
      const isPressing = event.key === 'Enter' || event.key === ' '
      if (!moving) {
        if (!isPressing || event.repeat) return
        event.preventDefault()
        lift(group, 'keyboard')
        return
      }
      if (event.key === 'Tab' || event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      event.stopPropagation()
      if (moving.by === 'pointer') return
      const change = stepOfArrow(event.key, sceneOf(moving)?.cells.isDownward ?? false)
      if (isPressing && !event.repeat) drop()
      else if (change) stepByKey(moving, change)
    },
    onBlur: () => {
      if (moving?.by === 'keyboard') cancel()
    },
  }

  const latest = useRef({ events, followPointer, cancel })
  useLayoutEffect(() => {
    latest.current = { events, followPointer, cancel }
  })

  const isStranded = moving !== null && (!canMove || !leadOf(moving))
  useLayoutEffect(() => {
    if (isStranded) latest.current.cancel()
  }, [isStranded])

  useLayoutEffect(() => {
    if (!moving) return
    const cards = findItemElements(stageRef.current, moving.flowId, new Set(moving.ids))
    const lifted = [...cards, ...(stageRef.current?.querySelectorAll<HTMLElement>('[data-grip]') ?? [])]
    const paint = () => {
      const { x, y } = progress.get().offset
      for (const element of lifted) element.style.translate = `${x}px ${y}px`
    }
    const follow = () => latest.current.followPointer()
    follow()
    paint()
    const stops = [progress.subscribe(paint), camera.subscribe(follow)]
    return () => {
      stops.forEach((stop) => stop())
      for (const element of lifted) element.style.translate = ''
    }
  }, [moving, layout, progress, camera, stageRef])

  useEffect(() => {
    if (!moving) return
    const cancelOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      latest.current.cancel()
    }
    window.addEventListener('keydown', cancelOnEscape, true)
    return () => window.removeEventListener('keydown', cancelOnEscape, true)
  }, [moving])

  const reachArea = useMemo(() => {
    const cells = moving && layout.cells.find(({ flowId }) => flowId === moving.flowId)
    const places = moving && placesOf(moving.flowId)
    if (!cells || !places) return null
    const points = [...places.current.values()]
    const size = { width: 1, height: 1 }
    const [cols, rows] = [points.map(({ col }) => col), points.map(({ row }) => row)]
    const corner = (pick: (...values: number[]) => number, past: number) => rectOfCell(cells, { col: pick(...cols) + past, row: pick(...rows) + past }, size)
    return unionOf([corner(Math.min, -1), corner(Math.max, 2)])
  }, [moving, layout, placesOf])

  useEffect(() => {
    if (moving?.by !== 'pointer' || !reachArea) return
    let last: number | null = null
    let frame = requestAnimationFrame(function pushEdge(time) {
      const seconds = Math.min(last === null ? 0 : (time - last) / 1000, LONGEST_FRAME_SECONDS)
      last = time
      const at = press.current?.at
      const from = camera.get()
      const corner = toScreen(reachArea, from)
      const push = at && edgePush(at, stageSize, { ...corner, width: reachArea.width * from.zoom, height: reachArea.height * from.zoom })
      if (push && (push.x !== 0 || push.y !== 0)) camera.moveTo({ ...from, x: from.x + push.x * seconds, y: from.y + push.y * seconds })
      frame = requestAnimationFrame(pushEdge)
    })
    return () => cancelAnimationFrame(frame)
  }, [moving, reachArea, camera, stageSize])

  const [gripEvents] = useState<GripEvents>(() => ({
    onPointerDown: (event, group) => latest.current.events.onPointerDown(event, group),
    onPointerMove: (event) => latest.current.events.onPointerMove(event),
    onPointerUp: (event) => latest.current.events.onPointerUp(event),
    onPointerCancel: (event) => latest.current.events.onPointerCancel(event),
    onKeyDown: (event, group) => latest.current.events.onKeyDown(event, group),
    onBlur: () => latest.current.events.onBlur(),
  }))

  return { progress, gripEvents }
}
