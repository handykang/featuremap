import type { Meta } from '@featuremap/schema/browser'
import { AnimatePresence, motion, useMotionValue, useSpring } from 'motion/react'
import { useReducedMotion } from '../lib/hooks/use-reduced-motion'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { EASE_OUT, SPRING_GLIDE } from '../lib/ease'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useViewSettings } from '../lib/view-settings'
import { cn } from '../lib/utils'
import {
  describeCard,
  tickIndexAt,
  tickScale,
  type CardStatus,
  type NavigatorCard,
} from '../model/card-navigator'
import { CardThumbnail } from './CardThumbnail'

const PREVIEW_WIDTH = 216
const PREVIEW_MARGIN = 12
const TICK_PITCH = 9
const RAIL_MIN_WIDTH = 44
const RAIL_MAX_WIDTH = 360
const PAGE_STEP = 5

const STATUS_COLOR: Record<CardStatus, string> = {
  added: 'bg-emerald-500 dark:bg-emerald-400',
  changed: 'bg-amber-500 dark:bg-amber-400',
  removed: 'bg-rose-500 dark:bg-rose-400',
  unchanged: 'bg-foreground',
  draft: 'bg-foreground',
  deprecated: 'bg-foreground',
}

const CHANGED_STATUSES: ReadonlySet<CardStatus | null> = new Set(['added', 'changed', 'removed'])

function tickOpacity(status: CardStatus | null, isCurrent: boolean): string {
  if (isCurrent) return 'opacity-100'
  return CHANGED_STATUSES.has(status) ? 'opacity-75' : 'opacity-30'
}

export interface CardTickRailProps {
  meta: Meta
  cards: NavigatorCard[]
  currentIndex: number
  pickedKeys?: ReadonlyMap<string, number>
  resolveImageUrl?: (path: string) => string
  onPick: (index: number) => void
}

export function CardTickRail({
  meta,
  cards,
  currentIndex,
  pickedKeys,
  resolveImageUrl,
  onPick,
}: CardTickRailProps) {
  const t = useViewerText()
  const { areCodesShown } = useViewSettings()
  const shouldReduceMotion = useReducedMotion()
  const railRef = useRef<HTMLDivElement>(null)
  const pointerX = useRef<number | null>(null)
  const isScrubbing = useRef(false)
  const [previewIndex, setPreviewIndex] = useState(-1)
  const [previewedFrom, setPreviewedFrom] = useState(currentIndex)
  if (previewedFrom !== currentIndex) {
    setPreviewedFrom(currentIndex)
    setPreviewIndex(-1)
  }
  const previewX = useMotionValue(0)
  const glidingX = useSpring(previewX, SPRING_GLIDE)

  const paintTicks = () => {
    const rail = railRef.current
    if (!rail) return
    const pointer = pointerX.current
    const pitch = pointer === null ? 0 : rail.clientWidth / Math.max(cards.length, 1)
    Array.from(rail.children).forEach((slot, index) => {
      const tick = slot.firstElementChild
      if (!(tick instanceof HTMLElement)) return
      const distance = pointer === null ? null : (index + 0.5) * pitch - pointer
      tick.style.transform = `scaleY(${tickScale(distance, index === currentIndex).toFixed(3)})`
    })
  }

  useLayoutEffect(paintTicks)

  const followPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rail = event.currentTarget
    const railBox = rail.getBoundingClientRect()
    const stageBox = (rail.closest('main') ?? rail).getBoundingClientRect()
    const offset = Math.min(railBox.width, Math.max(0, event.clientX - railBox.left))
    pointerX.current = offset
    const half = PREVIEW_WIDTH / 2
    const lowest = stageBox.left + PREVIEW_MARGIN + half - railBox.left
    const highest = stageBox.right - PREVIEW_MARGIN - half - railBox.left
    const nextX = Math.max(lowest, Math.min(highest, offset)) - half
    previewX.set(nextX)
    if (previewIndex < 0 || shouldReduceMotion) glidingX.jump(nextX)
    paintTicks()
    return tickIndexAt(offset, railBox.width, cards.length)
  }

  const leave = () => {
    isScrubbing.current = false
    pointerX.current = null
    setPreviewIndex(-1)
    paintTicks()
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    isScrubbing.current = true
    setPreviewIndex(followPointer(event))
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' && !isScrubbing.current) return
    setPreviewIndex(followPointer(event))
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing.current) return
    const index = followPointer(event)
    leave()
    if (index >= 0) onPick(index)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = cards.length - 1
    const targets: Partial<Record<string, number>> = {
      ArrowLeft: currentIndex < 0 ? last : currentIndex - 1,
      ArrowDown: currentIndex < 0 ? last : currentIndex - 1,
      ArrowRight: currentIndex + 1,
      ArrowUp: currentIndex + 1,
      PageDown: currentIndex - PAGE_STEP,
      PageUp: currentIndex + PAGE_STEP,
      Home: 0,
      End: last,
    }
    const target = targets[event.key]
    if (target === undefined || event.metaKey || event.ctrlKey || event.altKey) return
    event.preventDefault()
    onPick(Math.min(last, Math.max(0, target)))
  }

  const current = cards[currentIndex]
  const preview = cards[previewIndex]
  const railWidth = Math.min(RAIL_MAX_WIDTH, Math.max(RAIL_MIN_WIDTH, cards.length * TICK_PITCH))

  return (
    <div className="relative h-full min-w-0 shrink" style={{ width: railWidth }}>
      <div
        ref={railRef}
        role="slider"
        tabIndex={0}
        aria-label={t('cards')}
        aria-orientation="horizontal"
        aria-valuemin={current ? 1 : 0}
        aria-valuemax={cards.length}
        aria-valuenow={currentIndex + 1}
        aria-valuetext={current ? describeCard(current, t) : t('noCardSelected')}
        onMouseDown={(event) => event.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={leave}
        onPointerLeave={() => {
          if (!isScrubbing.current) leave()
        }}
        onKeyDown={handleKeyDown}
        className="flex h-full w-full cursor-pointer touch-none items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {cards.map(({ key, status }, index) => (
          <span key={key} className="flex h-6 min-w-0 flex-1 items-center justify-center">
            <span
              data-tick={status ?? 'plain'}
              className={cn(
                'block h-full w-[min(2px,60%)] rounded-full transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none',
                pickedKeys?.has(key)
                  ? 'bg-primary'
                  : cn(status ? STATUS_COLOR[status] : 'bg-foreground', tickOpacity(status, index === currentIndex)),
              )}
            />
          </span>
        ))}
      </div>
      <AnimatePresence>
        {preview && (
          <motion.div
            data-testid="card-preview"
            aria-hidden
            style={{ x: glidingX, width: PREVIEW_WIDTH }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14, ease: EASE_OUT }}
            className="pointer-events-none absolute bottom-full left-0 z-30 mb-3 rounded-2xl border border-border-strong bg-popover p-2 text-popover-foreground shadow-xl"
          >
            <div className="flex h-[118px] flex-col justify-center overflow-hidden rounded-lg bg-muted/60">
              <CardThumbnail
                meta={meta}
                card={preview.node.card}
                resolveImageUrl={resolveImageUrl}
                isCompact={false}
                className="h-full"
              />
            </div>
            <div className="flex items-center justify-between gap-2 px-1 pt-2 text-[11px] font-medium text-muted-foreground">
              <span className="font-mono text-foreground">
                {(areCodesShown ? preview.node.card.code : undefined) ?? `${previewIndex + 1}/${cards.length}`}
              </span>
              {preview.status && (
                <span className="inline-flex items-center gap-1.5">
                  {CHANGED_STATUSES.has(preview.status) && (
                    <span className={cn('size-1.5 rounded-full', STATUS_COLOR[preview.status])} />
                  )}
                  {t(preview.status)}
                </span>
              )}
            </div>
            <div className="truncate px-1 pb-0.5 text-[13px] font-semibold tracking-tight">
              <MapText>{preview.node.card.title}</MapText>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
