import type { CardChange, DiffSummary, EdgeChange, Flow, Meta } from '@featuremap/schema/browser'
import {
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
import { MISSING_FIELD_LABEL } from '../model/agent-context'
import { clampZoom, zoomAt, type CanvasCamera } from '../model/canvas-camera'
import { computeCanvasLayout } from '../model/canvas-layout'
import {
  clampToSize,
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
import { Card as BeuiCard } from '../ui/card'
import { cn } from '../lib/utils'
import { AudienceBadge, DiffStatusBadge, LifecycleBadge } from './badges'
import { CardConditionsPopover } from './CardConditionsPopover'
import { WireframeMock } from './WireframeMock'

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

const MINIMAP_SIZE: Size = { width: 154, height: 72 }

function nodeRingClass(type: CardChange['type'] | undefined, isSelected: boolean): string {
  if (isSelected) {
    return 'border-primary ring-2 ring-primary/35 shadow-[0_0_28px_rgba(99,102,241,0.22)] dark:border-indigo-400 dark:ring-indigo-400/45 dark:shadow-[0_0_34px_rgba(99,102,241,0.3)]'
  }
  if (type === 'added') {
    return 'border-emerald-400/80 ring-2 ring-emerald-500/18 shadow-[0_0_26px_rgba(16,185,129,0.16)] dark:border-emerald-400/70 dark:ring-emerald-400/25 dark:shadow-[0_0_30px_rgba(16,185,129,0.22)]'
  }
  if (type === 'changed') {
    return 'border-amber-400/85 ring-2 ring-amber-500/18 shadow-[0_0_26px_rgba(245,158,11,0.18)] dark:border-amber-400/75 dark:ring-amber-400/28 dark:shadow-[0_0_32px_rgba(245,158,11,0.24)]'
  }
  if (type === 'removed') {
    return 'border-dashed border-rose-400/80 ring-2 ring-rose-500/15 dark:border-rose-400/70 dark:ring-rose-400/20'
  }
  return 'border-border shadow-sm hover:border-border-strong'
}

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
  const [minimapDrag, setMinimapDrag] = useState<{
    transform: MinimapTransform
    grabX: number
    grabY: number
  } | null>(null)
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

  const layout = useMemo(
    () => computeCanvasLayout(flows, isDiffEnabled ? edgeChangesByKey : new Map()),
    [flows, isDiffEnabled, edgeChangesByKey],
  )

  const primaryColumn = useMemo(
    () => meta.columns.find((col) => col.kind === 'web') ?? meta.columns[0],
    [meta.columns],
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

  const contentBounds = useMemo(() => computeContentBounds(layout.nodes, layout), [layout])
  const viewState = { container: stageSize, panX: camera.x, panY: camera.y, zoom }
  const visibleWorld = computeVisibleWorldRect(viewState)
  // Frozen while dragging: rescaling under the pointer would make the rectangle run away from it.
  const minimapTransform =
    minimapDrag?.transform ??
    computeMinimapTransform(unionRects(contentBounds, visibleWorld), MINIMAP_SIZE)
  const viewportRect = computeViewportRect(minimapTransform, viewState, MINIMAP_SIZE)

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
      return
    }
    setMinimapDrag({ transform: minimapTransform, grabX: 0, grabY: 0 })
    setPan(panForMinimapPoint(minimapTransform, point, stageSize, zoom))
  }

  const handleMinimapPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!minimapDrag) return
    event.stopPropagation()
    const point = minimapPoint(event)
    setPan(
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
  }

  const hoveredNode =
    hoveredKey && !selectedCardId && !isDragging && !minimapDrag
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
        {layout.lanes.map((lane) => (
          <div
            key={lane.flowId}
            className="pointer-events-none absolute rounded-2xl border border-border bg-[#fcfcfd] dark:bg-[#0f1117]"
            style={{
              left: lane.x,
              top: lane.y,
              width: lane.width,
              height: lane.height,
            }}
          >
            <div className="inline-flex items-center gap-1.5 rounded-br-lg rounded-tl-2xl border-r border-b border-border bg-card px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted-foreground dark:bg-[#141720]">
              {lane.group ? `${lane.group} · ${lane.title}` : lane.title}
            </div>
          </div>
        ))}

        <svg
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          <defs>
            <marker
              id="fm-arrow-neutral"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" className="fill-zinc-400 dark:fill-zinc-500" />
            </marker>
            <marker
              id="fm-arrow-added"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
            </marker>
            <marker
              id="fm-arrow-changed"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
            </marker>
            <marker
              id="fm-arrow-removed"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
            </marker>
          </defs>
          {layout.edges.map((edge) => {
            const colorClass =
              edge.diffType === 'added'
                ? 'stroke-emerald-500'
                : edge.diffType === 'changed'
                  ? 'stroke-amber-500'
                  : edge.diffType === 'removed'
                    ? 'stroke-rose-500'
                    : 'stroke-zinc-400 dark:stroke-zinc-500/80'
            const markerId =
              edge.diffType === 'added'
                ? 'url(#fm-arrow-added)'
                : edge.diffType === 'changed'
                  ? 'url(#fm-arrow-changed)'
                  : edge.diffType === 'removed'
                    ? 'url(#fm-arrow-removed)'
                    : 'url(#fm-arrow-neutral)'
            return (
              <path
                key={edge.key}
                d={edge.path}
                fill="none"
                strokeWidth={edge.diffType ? 2.2 : 1.75}
                strokeDasharray={edge.diffType === 'removed' ? '5 4' : undefined}
                markerEnd={markerId}
                className={colorClass}
              />
            )
          })}
        </svg>

        {layout.edges.map((edge) =>
          edge.label ? (
            <div
              key={`${edge.key}-label`}
              className={cn(
                'pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold shadow-xs',
                edge.diffType === 'added'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-950/90 dark:text-emerald-300'
                  : edge.diffType === 'changed'
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/45 dark:bg-amber-950/90 dark:text-amber-300'
                    : edge.diffType === 'removed'
                      ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/45 dark:bg-rose-950/90 dark:text-rose-300'
                      : 'border-border-strong bg-card text-secondary-foreground dark:bg-[#141720]',
              )}
              style={{ left: edge.labelX, top: edge.labelY }}
            >
              {edge.diffType === 'added' ? `+ ${edge.label}` : edge.label}
            </div>
          ) : null,
        )}

        {layout.nodes.map((node) => {
          const change = isDiffEnabled
            ? cardChangesByKey.get(cardKey(node.flowId, node.card.id))
            : undefined
          const isSelected = selectedCardId === node.card.id
          const view = primaryColumn ? node.card.views?.[primaryColumn.key] : undefined
          const imageUrl = view?.image && resolveImageUrl ? resolveImageUrl(view.image) : undefined
          const primaryRoute = node.card.agent?.routes?.[0] ?? view?.path ?? MISSING_FIELD_LABEL

          const nodeKey = cardKey(node.flowId, node.card.id)
          const clearHover = () => setHoveredKey((current) => (current === nodeKey ? null : current))

          return (
            <BeuiCard
              key={nodeKey}
              data-canvas-node="true"
              size="compact"
              role="button"
              tabIndex={0}
              aria-describedby={hoveredNode === node ? popoverId : undefined}
              onPointerEnter={(event) => {
                if (event.pointerType !== 'touch') setHoveredKey(nodeKey)
              }}
              onPointerLeave={clearHover}
              onFocus={(event) => {
                if (event.currentTarget.matches(':focus-visible')) setHoveredKey(nodeKey)
              }}
              onBlur={clearHover}
              onClick={(event) => {
                event.stopPropagation()
                onSelectCard(node.flowId, node.card.id)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelectCard(node.flowId, node.card.id)
                }
              }}
              className={cn(
                'absolute flex cursor-pointer flex-col justify-between gap-2 rounded-xl border bg-card p-2.5 text-left transition-[border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                nodeRingClass(change?.type, isSelected),
              )}
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                height: node.height,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {node.card.code && (
                    <span className="inline-flex shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-foreground">
                      {node.card.code}
                    </span>
                  )}
                  <span className="truncate text-[13px] font-semibold tracking-tight text-foreground">
                    {node.card.title}
                  </span>
                </div>
                {change ? (
                  <DiffStatusBadge type={change.type} className="px-1.5 py-0 text-[10px]" />
                ) : (
                  <LifecycleBadge lifecycle={node.card.lifecycle} />
                )}
              </div>

              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={`${node.card.title} screenshot`}
                  draggable={false}
                  className="h-[82px] w-full rounded-lg border border-black/10 object-cover object-top dark:border-white/10"
                />
              ) : primaryColumn && (
                <WireframeMock
                  card={node.card}
                  column={primaryColumn}
                  view={view}
                  compact
                />
              )}

              <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-1.5">
                <div className="flex min-w-0 items-center gap-1 overflow-hidden">
                  {(node.card.conditions?.who ?? []).slice(0, 2).map((key) => (
                    <AudienceBadge key={key} meta={meta} audienceKey={key} />
                  ))}
                </div>
                <span className="truncate font-mono text-[10px] text-muted-foreground">
                  {primaryRoute}
                </span>
              </div>
            </BeuiCard>
          )
        })}
      </div>

      <div
        data-canvas-ui="true"
        className="glass absolute bottom-[68px] left-4 z-20 hidden w-[176px] flex-col gap-1.5 rounded-xl p-2.5 lg:flex"
      >
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          <span>Overview</span>
          <span className="font-mono tabular-nums">{layout.nodes.length}</span>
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
          {layout.nodes.map((node) => {
            const change = isDiffEnabled
              ? cardChangesByKey.get(cardKey(node.flowId, node.card.id))
              : undefined
            return (
              <span
                key={`mm-${node.card.id}`}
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
