import type { CardChange } from '@featuremap/schema/browser'
import { Map as MapIcon, Minimize2 } from 'lucide-react'
import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { useCameraValue, type CameraController } from '../lib/hooks/use-canvas-camera'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import type { CanvasLayout } from '../model/canvas-layout'
import {
  clampToSize,
  coversAnyCard,
  computeContentBounds,
  computeMinimapTransform,
  computeViewportRect,
  computeVisibleWorldRect,
  minimapToWorld,
  panForMinimapPoint,
  unionRects,
  worldToMinimap,
  type MinimapTransform,
  type Size,
} from '../model/minimap'
import { cardKey } from '../model/versions'
import { cn } from '../lib/utils'

const MINIMAP_SIZE: Size = { width: 154, height: 72 }
const PANEL_SIZE: Size = { width: 176, height: 122 }
const PANEL_MARGIN = 16
const STACKED_PANEL_BOTTOM = 68
const STACKED_MAX_STAGE_WIDTH = 900

type Fold = 'auto' | 'folded' | 'opened'

export interface CanvasMinimapProps {
  layout: CanvasLayout
  cardChangesByKey: ReadonlyMap<string, CardChange>
  camera: CameraController
  stageSize: Size
  onDragChange: (isDragging: boolean) => void
}

export function CanvasMinimap({
  layout,
  cardChangesByKey,
  camera,
  stageSize,
  onDragChange,
}: CanvasMinimapProps) {
  const t = useViewerText()
  const { x, y, zoom } = useCameraValue(camera, (current) => current)
  const panTo = (pan: { x: number; y: number }) => camera.moveTo({ zoom, ...pan })
  const [minimapDrag, setMinimapDrag] = useState<{
    transform: MinimapTransform
    grabX: number
    grabY: number
  } | null>(null)
  const [fold, setFold] = useState<Fold>('auto')
  const isFocusMoving = useRef(false)
  const toggleTo = (next: Fold) => {
    isFocusMoving.current = true
    setFold(next)
  }
  const takeFocus = (button: HTMLButtonElement | null) => {
    if (button && isFocusMoving.current) button.focus()
    if (button) isFocusMoving.current = false
  }
  const contentBounds = useMemo(() => computeContentBounds([...layout.nodes, ...layout.uses], layout), [layout])
  const viewState = { container: stageSize, panX: x, panY: y, zoom }
  const visibleWorld = computeVisibleWorldRect(viewState)
  const minimapTransform =
    minimapDrag?.transform ??
    computeMinimapTransform(unionRects(contentBounds, visibleWorld), MINIMAP_SIZE)
  const viewportRect = computeViewportRect(minimapTransform, viewState, MINIMAP_SIZE)

  const isAllVisible =
    visibleWorld.x <= contentBounds.x &&
    visibleWorld.y <= contentBounds.y &&
    visibleWorld.x + visibleWorld.width >= contentBounds.x + contentBounds.width &&
    visibleWorld.y + visibleWorld.height >= contentBounds.y + contentBounds.height
  const isHidden = isAllVisible && !minimapDrag
  const panelBottom = stageSize.width < STACKED_MAX_STAGE_WIDTH ? STACKED_PANEL_BOTTOM : PANEL_MARGIN
  const panel = { x: stageSize.width - PANEL_MARGIN - PANEL_SIZE.width, y: stageSize.height - panelBottom - PANEL_SIZE.height, ...PANEL_SIZE }
  if (isHidden && fold === 'folded') setFold('auto')
  if (!isHidden && !minimapDrag && fold === 'auto' && !camera.isFlying() && coversAnyCard(panel, [...layout.nodes, ...layout.uses], viewState)) setFold('folded')
  if (isHidden) return null
  if (fold === 'folded') {
    return (
      <button
        ref={takeFocus}
        type="button"
        data-canvas-ui="true"
        aria-expanded={false}
        aria-label={t('openMinimap')}
        title={t('openMinimap')}
        onClick={() => toggleTo('opened')}
        className="glass absolute right-4 bottom-[68px] z-20 grid size-9 cursor-pointer place-items-center rounded-xl text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @min-[900px]:bottom-4"
      >
        <MapIcon aria-hidden className="size-4" />
      </button>
    )
  }

  const minimapPoint = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    return clampToSize(
      {
        x: event.clientX - box.left - event.currentTarget.clientLeft,
        y: event.clientY - box.top - event.currentTarget.clientTop,
      },
      MINIMAP_SIZE,
    )
  }

  const handleMinimapPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    camera.stop()
    event.currentTarget.setPointerCapture(event.pointerId)
    const point = minimapPoint(event)
    const world = minimapToWorld(minimapTransform, point)
    const isInsideViewport =
      world.x >= visibleWorld.x &&
      world.x <= visibleWorld.x + visibleWorld.width &&
      world.y >= visibleWorld.y &&
      world.y <= visibleWorld.y + visibleWorld.height
    if (isInsideViewport) {
      const center = worldToMinimap(minimapTransform, {
        x: visibleWorld.x + visibleWorld.width / 2,
        y: visibleWorld.y + visibleWorld.height / 2,
      })
      setMinimapDrag({
        transform: minimapTransform,
        grabX: point.x - center.x,
        grabY: point.y - center.y,
      })
      onDragChange(true)
      return
    }
    setMinimapDrag({ transform: minimapTransform, grabX: 0, grabY: 0 })
    onDragChange(true)
    panTo(panForMinimapPoint(minimapTransform, point, stageSize, zoom))
  }

  const handleMinimapPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!minimapDrag) return
    event.stopPropagation()
    const point = minimapPoint(event)
    panTo(
      panForMinimapPoint(
        minimapDrag.transform,
        { x: point.x - minimapDrag.grabX, y: point.y - minimapDrag.grabY },
        stageSize,
        zoom,
      ),
    )
  }

  const handleMinimapPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation()
    setMinimapDrag(null)
    onDragChange(false)
  }

  return (
    <div
      data-canvas-ui="true"
      className="glass absolute right-4 bottom-[68px] z-20 flex w-[176px] flex-col gap-1.5 rounded-xl p-2.5 @min-[900px]:bottom-4"
    >
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
        <span>{t('minimap')}</span>
        <span className="flex items-center gap-1.5">
          <span className="font-mono tabular-nums">{layout.nodes.length}</span>
          <button
            ref={takeFocus}
            type="button"
            aria-expanded
            aria-label={t('foldMinimap')}
            title={t('foldMinimap')}
            onClick={() => toggleTo('folded')}
            className="-my-1 grid size-6 cursor-pointer place-items-center rounded-md outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Minimize2 aria-hidden className="size-3" />
          </button>
        </span>
      </div>
      <div
        data-testid="canvas-minimap"
        role="presentation"
        onPointerDown={handleMinimapPointerDown}
        onPointerMove={handleMinimapPointerMove}
        onPointerUp={handleMinimapPointerUp}
        onPointerCancel={handleMinimapPointerUp}
        className="relative h-[74px] w-full cursor-pointer touch-none overflow-hidden rounded-md border border-border/70 bg-muted/60 dark:bg-black/35"
      >
        {layout.uses.map((place) => (
          <span
            key={place.key}
            data-minimap-use=""
            className="absolute rounded-[2px] border border-foreground/30"
            style={{
              left: minimapTransform.offsetX + (place.x - minimapTransform.bounds.x) * minimapTransform.scale,
              top: minimapTransform.offsetY + (place.y - minimapTransform.bounds.y) * minimapTransform.scale,
              width: Math.max(3, place.width * minimapTransform.scale),
              height: Math.max(2, place.height * minimapTransform.scale),
            }}
          />
        ))}
        {layout.nodes.map((node) => {
          const key = cardKey(node.flowId, node.card.id)
          const change = cardChangesByKey.get(key)
          return (
            <span
              key={key}
              className={cn(
                'absolute rounded-[2px]',
                change?.type === 'added'
                  ? 'bg-emerald-500'
                  : change?.type === 'changed'
                    ? 'bg-amber-500'
                    : change?.type === 'removed'
                      ? 'bg-rose-500'
                      : 'bg-foreground/30',
              )}
              style={{
                left: minimapTransform.offsetX + (node.x - minimapTransform.bounds.x) * minimapTransform.scale,
                top: minimapTransform.offsetY + (node.y - minimapTransform.bounds.y) * minimapTransform.scale,
                width: Math.max(3, node.width * minimapTransform.scale),
                height: Math.max(2, node.height * minimapTransform.scale),
              }}
            />
          )
        })}
        <span
          data-testid="minimap-viewport"
          aria-hidden
          className="pointer-events-none absolute rounded-[3px] border-[1.5px] border-indigo-600 bg-indigo-500/15 shadow-[0_0_0_1px_rgba(255,255,255,0.55)] dark:border-indigo-300 dark:bg-indigo-400/20 dark:shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
          style={{
            left: viewportRect.x,
            top: viewportRect.y,
            width: viewportRect.width,
            height: viewportRect.height,
          }}
        />
      </div>
    </div>
  )
}
