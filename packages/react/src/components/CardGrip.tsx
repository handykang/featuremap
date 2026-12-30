import { Move } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCameraValue, type CameraController } from '../lib/hooks/use-canvas-camera'
import type { GripEvents } from '../lib/hooks/use-card-moving'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { CanvasCamera } from '../model/canvas-camera'
import type { Rect, Size } from '../model/minimap'
import type { CardGroup } from '../model/moving-cards'

export type GripTone = 'hovered' | 'selected' | 'gathered' | 'moving'

export interface CardGripProps {
  group: CardGroup
  title: string
  area: Rect
  tone: GripTone
  camera: CameraController
  stageSize: Size
  topEdge: number
  events: GripEvents
  onGather: (() => void) | null
  onHoverChange: (isHovered: boolean) => void
}

const RISE = 11
const FRAME_ROOM = 12
const LABEL_ROOM = 150
const TOUCH_AREA = "before:absolute before:-inset-x-[5px] before:-inset-y-[9px] before:content-['']"

function placeGrip({ x, y, zoom }: CanvasCamera, area: Rect, topEdge: number, stage: Size) {
  const top = y + area.y * zoom - RISE
  const lowest = y + (area.y + area.height) * zoom
  const shownTop = Math.max(top, Math.min(topEdge, lowest))
  const centerX = x + (area.x + area.width / 2) * zoom
  return `${(shownTop - y) / zoom}|${1 / zoom}|${centerX + LABEL_ROOM > stage.width ? 'left' : 'right'}`
}

export function CardGrip({ group, title, area, tone, camera, stageSize, topEdge, events, onGather, onHoverChange }: CardGripProps): ReactNode {
  const t = useViewerText()
  const [top, scale, side] = useCameraValue(camera, (at) => placeGrip(at, area, topEdge, stageSize)).split('|')
  const count = group.ids.length
  const isGrabbed = tone === 'moving'
  return (
    <div
      data-grip={group.leadId}
      data-canvas-ui="true"
      className="absolute z-40 size-0"
      style={{ left: area.x + area.width / 2, top: Number(top) }}
      onPointerEnter={(event) => event.pointerType !== 'touch' && onHoverChange(true)}
      onPointerLeave={() => onHoverChange(false)}
    >
      {count > 1 && (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-2xl border-dashed border-primary/70 bg-primary/5 [border-width:calc(var(--fm-edge)*0.75)]"
          style={{ left: -area.width / 2 - FRAME_ROOM, top: area.y - Number(top) - FRAME_ROOM, width: area.width + FRAME_ROOM * 2, height: area.height + FRAME_ROOM * 2 }}
        />
      )}
      <div className="absolute top-0 left-0" style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <button
          type="button"
          aria-label={count > 1 ? t('moveCards', { count }) : t('moveCard', { title })}
          aria-pressed={isGrabbed}
          title={isGrabbed ? undefined : t('moveHint')}
          onPointerDown={(event) => events.onPointerDown(event, group)}
          onPointerMove={events.onPointerMove}
          onPointerUp={events.onPointerUp}
          onPointerCancel={events.onPointerCancel}
          onKeyDown={(event) => events.onKeyDown(event, group)}
          onFocus={(event) => event.currentTarget.matches(':focus-visible') && onHoverChange(true)}
          onBlur={() => {
            events.onBlur()
            onHoverChange(false)
          }}
          onContextMenu={(event) => event.preventDefault()}
          className={cn(
            'absolute grid h-7 w-9 -translate-x-1/2 -translate-y-1/2 touch-none place-items-center rounded-lg border shadow-md outline-none transition-[background-color,color,border-color] duration-150 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
            TOUCH_AREA,
            isGrabbed ? 'cursor-grabbing border-primary bg-primary text-primary-foreground' : 'cursor-grab bg-card text-primary hover:bg-accent',
            !isGrabbed && (tone === 'hovered' ? 'border-border-strong text-secondary-foreground' : 'border-primary'),
          )}
        >
          <Move aria-hidden className="size-4" />
        </button>
        {tone === 'gathered' && count > 0 && <GripLabel side={side}>{t('gatheredCount', { count })}</GripLabel>}
        {tone === 'selected' && onGather && (
          <button
            type="button"
            onClick={onGather}
            onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && event.stopPropagation()}
            className={cn(
              LABEL,
              LABEL_SIDE[side === 'left' ? 'left' : 'right'],
              TOUCH_AREA,
              'cursor-pointer outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
            )}
          >
            {t('gatherCards')}
          </button>
        )}
      </div>
    </div>
  )
}

const LABEL =
  'absolute flex h-7 -translate-y-1/2 items-center rounded-lg border border-border bg-card px-2.5 text-xs font-semibold whitespace-nowrap text-foreground shadow-md'

const LABEL_SIDE = { left: 'right-6', right: 'left-6' } as const

function GripLabel({ side, children }: { side: string | undefined; children: ReactNode }) {
  return <span className={cn(LABEL, LABEL_SIDE[side === 'left' ? 'left' : 'right'], 'pointer-events-none')}>{children}</span>
}
