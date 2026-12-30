import type { Meta } from '@featuremap/schema/browser'
import { ArrowLeftRight } from 'lucide-react'
import { useMemo, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import type { ProgressStore } from '../lib/hooks/use-card-moving'
import { MapText } from '../lib/map-text'
import type { CanvasLayout } from '../model/canvas-layout'
import { planMove, type FlowPlaces } from '../model/card-places'
import { rectOfCell } from '../model/lane-cells'
import type { Rect } from '../model/minimap'
import { doTouch, listPlaced, type MovingCards } from '../model/moving-cards'
import { cardKey } from '../model/versions'
import { CanvasCardFace } from './CanvasCardFace'

interface MovePreviewProps {
  meta: Meta
  moving: MovingCards
  layout: CanvasLayout
  places: FlowPlaces
  titles: ReadonlyMap<string, string>
  progress: ProgressStore
  resolveImageUrl?: (path: string) => string
}

const BOX = 'pointer-events-none absolute rounded-xl border-dashed [border-width:var(--fm-edge)]'

const rectStyle = ({ x, y, width, height }: Rect): CSSProperties => ({ left: x, top: y, width, height })

export function MovePreview({ meta, moving, layout, places, titles, progress, resolveImageUrl }: MovePreviewProps): ReactNode {
  const readStep = () => progress.get().step
  const step = useSyncExternalStore(progress.subscribe, readStep, readStep)
  const cells = layout.cells.find(({ flowId }) => flowId === moving.flowId)
  const items = useMemo(() => listPlaced(layout, moving.flowId), [layout, moving.flowId])
  if (!cells) return null

  const { moved, displaced } = planMove(places.current, moving.ids, step)
  const lead = items.find(({ id }) => id === moving.leadId)
  const landing = (plan: typeof moved) =>
    [...plan].flatMap(([id, cell]) => {
      const size = items.find((item) => item.id === id) ?? lead
      return size ? [{ id, title: titles.get(cardKey(moving.flowId, id)) ?? '', ...rectOfCell(cells, cell, size) }] : []
    })
  const makingRoom = landing(displaced)
  return (
    <>
      {items
        .filter(({ id }) => moved.has(id))
        .map((home) => {
          const node = layout.nodes.find(({ flowId, card }) => flowId === moving.flowId && card.id === home.id)
          const isTaken = makingRoom.some((other) => doTouch(other, home))
          return (
            <div key={home.id} data-move-home={home.id} aria-hidden className={`${BOX} flex flex-col border-border-strong bg-muted/60 p-2`} style={rectStyle(home)}>
              {node && !isTaken && (
                <div className="flex min-h-0 flex-1 flex-col opacity-25">
                  <CanvasCardFace meta={meta} card={node.card} step={undefined} changeType={undefined} isStart={false} isCurrent={false} resolveImageUrl={resolveImageUrl} />
                </div>
              )}
            </div>
          )
        })}
      {makingRoom.map((item) => (
        <div
          key={item.id}
          data-move-room={item.id}
          aria-hidden
          className={`${BOX} z-20 flex items-center justify-center gap-2 border-foreground/50 bg-card/85 px-3 text-(length:--fm-title) font-bold text-foreground`}
          style={rectStyle(item)}
        >
          <ArrowLeftRight className="size-[1.1em] shrink-0" />
          <span className="line-clamp-2 min-w-0 keep-words">
            <MapText>{item.title}</MapText>
          </span>
        </div>
      ))}
      {landing(moved).map((item) => (
        <div key={item.id} data-move-target={item.id} aria-hidden className={`${BOX} z-20 border-primary bg-primary/12`} style={rectStyle(item)} />
      ))}
    </>
  )
}
