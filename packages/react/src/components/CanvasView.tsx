import type { CardChange, DiffSummary, EdgeChange, Flow, Meta } from '@featuremap/schema/browser'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { clampZoom, zoomAt, type CanvasCamera } from '../model/canvas-camera'
import { computeCanvasLayout } from '../model/canvas-layout'
import type { Size } from '../model/minimap'
import { cardKey } from '../model/versions'
import { cn } from '../lib/utils'
import { CanvasBoard } from './CanvasBoard'
import { CanvasMinimap } from './CanvasMinimap'
import { CardConditionsPopover } from './CardConditionsPopover'

export interface CanvasViewProps {
  meta: Meta
  flows: Flow[]
  selectedCardId: string | null
  isDiffEnabled: boolean
  diffSummary: DiffSummary
  cardChangesByKey: ReadonlyMap<string, CardChange>
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>
  resolveImageUrl?: (path: string) => string
  onSelectCard: (flowId: string, cardId: string) => void
}

const NO_CHANGES: ReadonlyMap<string, never> = new Map<string, never>()

export function CanvasView({
  meta,
  flows,
  selectedCardId,
  isDiffEnabled,
  diffSummary,
  cardChangesByKey,
  edgeChangesByKey,
  resolveImageUrl,
  onSelectCard,
}: CanvasViewProps) {
  const [camera, setCamera] = useState<CanvasCamera>({ x: 16, y: 54, zoom: 0.92 })
  const { zoom } = camera
  const setPan = (pan: { x: number; y: number }) => setCamera((current) => ({ ...current, ...pan }))
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const popoverId = useId()
  const [isDragging, setIsDragging] = useState(false)
  const dragOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [isMinimapDragging, setIsMinimapDragging] = useState(false)
  const [stageSize, setStageSize] = useState<Size>({ width: 960, height: 600 })

  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      setStageSize((current) =>
        current.width === stage.clientWidth && current.height === stage.clientHeight
          ? current
          : { width: stage.clientWidth, height: stage.clientHeight },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [])

  const visibleChanges = isDiffEnabled ? cardChangesByKey : NO_CHANGES
  const visibleEdgeChanges = isDiffEnabled ? edgeChangesByKey : NO_CHANGES
  const layout = useMemo(() => computeCanvasLayout(flows, visibleEdgeChanges), [flows, visibleEdgeChanges])

  const handleLeaveCard = useCallback(
    (key: string) => setHoveredKey((current) => (current === key ? null : current)),
    [],
  )

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    if ((event.target as Element).closest('[data-canvas-node="true"], [data-canvas-ui="true"]')) {
      return
    }
    dragOrigin.current = {
      x: event.clientX,
      y: event.clientY,
      panX: camera.x,
      panY: camera.y,
    }
    setIsDragging(true)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragOrigin.current
    if (!start) return
    setPan({
      x: start.panX + (event.clientX - start.x),
      y: start.panY + (event.clientY - start.y),
    })
  }

  const handlePointerUp = () => {
    dragOrigin.current = null
    setIsDragging(false)
  }

  // React registers wheel listeners as passive, so preventDefault() there cannot stop the browser's own pinch zoom.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) {
        const box = stage.getBoundingClientRect()
        const anchor = { x: event.clientX - box.left, y: event.clientY - box.top }
        setCamera((current) => zoomAt(current, event.deltaY < 0 ? 0.08 : -0.08, anchor))
        return
      }
      setCamera((current) => ({
        ...current,
        x: current.x - event.deltaX * 0.65,
        y: current.y - event.deltaY * 0.65,
      }))
    }
    stage.addEventListener('wheel', handleWheel, { passive: false })
    return () => stage.removeEventListener('wheel', handleWheel)
  }, [])

  const zoomByButton = (delta: number) =>
    setCamera((current) =>
      zoomAt(current, delta, { x: stageSize.width / 2, y: stageSize.height / 2 }),
    )

  const handleFit = () => {
    const availW = Math.max(stageSize.width - 36, 400)
    const availH = Math.max(stageSize.height - 96, 300)
    const fitted = clampZoom(Math.min(availW / layout.width, availH / layout.height, 1.05))
    setCamera({
      zoom: fitted,
      x: Math.max(12, Math.round((stageSize.width - layout.width * fitted) / 2)),
      y: 54,
    })
  }

  const hoveredNode =
    hoveredKey && !selectedCardId && !isDragging && !isMinimapDragging
      ? layout.nodes.find((node) => cardKey(node.flowId, node.card.id) === hoveredKey)
      : undefined

  return (
    <main
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={cn(
        'fm-dot-canvas relative flex-1 overflow-hidden select-none',
        isDragging ? 'cursor-grabbing' : 'cursor-grab',
      )}
      style={
        {
          '--fm-dot-x': `${camera.x}px`,
          '--fm-dot-y': `${camera.y}px`,
          '--fm-dot-size': `${(zoom < 0.6 ? 44 : 22) * zoom}px`,
        } as CSSProperties
      }
    >
      <div
        data-canvas-ui="true"
        className="pointer-events-none absolute top-3.5 right-4 left-4 z-20 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="glass pointer-events-auto inline-flex items-center gap-3 rounded-xl px-3 py-1.5 text-xs">
          <span className="font-semibold text-foreground">
            {flows.length === 1 ? flows[0]?.title : `All Flows (${flows.length})`}
          </span>
          {isDiffEnabled && (
            <>
              <span className="h-3.5 w-px bg-border" />
              <span className="inline-flex items-center gap-1.5 font-medium text-secondary-foreground tabular-nums">
                <span className="size-2 rounded-full bg-emerald-500" />
                Added ({diffSummary.cards.added})
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-secondary-foreground tabular-nums">
                <span className="size-2 rounded-full bg-amber-500" />
                Changed ({diffSummary.cards.changed})
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-secondary-foreground tabular-nums">
                <span className="size-2 rounded-full bg-rose-500" />
                Removed ({diffSummary.cards.removed})
              </span>
            </>
          )}
        </div>
        <div className="glass pointer-events-auto hidden rounded-xl px-3 py-1.5 text-[11.5px] text-muted-foreground md:block">
          Drag canvas to pan · Hover a card for who/where · Click for full 5W1H
        </div>
      </div>

      <div
        className="relative origin-top-left"
        style={{
          width: layout.width,
          height: layout.height,
          transform: `translate(${camera.x}px, ${camera.y}px) scale(${zoom})`,
        }}
      >
        <CanvasBoard
          meta={meta}
          layout={layout}
          cardChangesByKey={visibleChanges}
          selectedCardId={selectedCardId}
          describedKey={hoveredNode ? hoveredKey : null}
          popoverId={popoverId}
          resolveImageUrl={resolveImageUrl}
          onHoverCard={setHoveredKey}
          onLeaveCard={handleLeaveCard}
          onSelectCard={onSelectCard}
        />
      </div>

      <CanvasMinimap
        layout={layout}
        cardChangesByKey={visibleChanges}
        camera={camera}
        stageSize={stageSize}
        onPan={setPan}
        onDragChange={setIsMinimapDragging}
      />

      <div
        data-canvas-ui="true"
        className="glass absolute right-4 bottom-4 z-20 inline-flex items-center gap-0.5 rounded-xl p-1"
      >
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => zoomByButton(-0.12)}
          className="inline-flex size-7 items-center justify-center rounded-lg text-secondary-foreground transition-colors hover:bg-muted active:scale-[0.96]"
        >
          <Minus className="size-3.5" />
        </button>
        <span className="min-w-[46px] text-center font-mono text-[11.5px] font-semibold tabular-nums text-foreground">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => zoomByButton(0.12)}
          className="inline-flex size-7 items-center justify-center rounded-lg text-secondary-foreground transition-colors hover:bg-muted active:scale-[0.96]"
        >
          <Plus className="size-3.5" />
        </button>
        <span className="mx-0.5 h-4 w-px bg-border" />
        <button
          type="button"
          aria-label="Fit canvas"
          onClick={handleFit}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11.5px] font-semibold text-secondary-foreground transition-colors hover:bg-muted active:scale-[0.96]"
        >
          <Maximize2 className="size-3" />
          Fit
        </button>
      </div>

      {hoveredNode && (
        <CardConditionsPopover
          id={popoverId}
          meta={meta}
          card={hoveredNode.card}
          stage={stageSize}
          anchor={{
            x: camera.x + hoveredNode.x * zoom,
            y: camera.y + hoveredNode.y * zoom,
            width: hoveredNode.width * zoom,
            height: hoveredNode.height * zoom,
          }}
        />
      )}
    </main>
  )
}
