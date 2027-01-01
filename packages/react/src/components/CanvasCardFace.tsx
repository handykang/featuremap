import type { Card, CardChange, Meta } from '@featuremap/schema/browser'
import { AppWindow, BookOpen, Camera, Layers, Minus, Pencil, Plus, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useCoverChoice } from '../lib/cover'
import { useFailedImages } from '../lib/hooks/use-failed-images'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useIsReader } from '../lib/reader'
import { useViewSettings } from '../lib/view-settings'
import { cn } from '../lib/utils'
import { hasPhoneCover, PHONE_SCREEN, routeOf } from '../model/card-shape'
import { pickCover, type NoImageReason } from '../model/cover'
import { isImageShrunk } from '../model/view-settings'
import { AudienceBadge, DiffStatusBadge, LifecycleBadge } from './badges'
import { ImageFailed } from './CardImage'
import { CardCheckCounts, CardProblemMark } from './CheckMarks'
import { StepNumber } from './StepNumber'

const PHONE_SCREEN_RATIO = PHONE_SCREEN.height / PHONE_SCREEN.width
const LONG_PAGE_RATIO = 1.35
const SHORT_TITLE = 'line-clamp-2 group-data-[zoom=tiny]/world:line-clamp-1 group-data-[zoom=micro]/world:line-clamp-1'

const CHANGE_MARK: Record<CardChange['type'], { icon: LucideIcon; className: string }> = {
  added: { icon: Plus, className: 'bg-emerald-600' },
  changed: { icon: Pencil, className: 'bg-amber-700' },
  removed: { icon: Minus, className: 'bg-rose-600' },
}

const PLACEHOLDER_ICON: Record<NoImageReason, LucideIcon> = {
  guide: BookOpen,
  notCaptured: Camera,
  notInColumn: Layers,
  notApplicable: Minus,
}

export interface CanvasCardFaceProps {
  meta: Meta
  card: Card
  step: number | undefined
  changeType: CardChange['type'] | undefined
  isStart: boolean
  isCurrent: boolean
  resolveImageUrl?: (path: string) => string
}

export function CanvasCardFace({ meta, card, step, changeType, isStart, isCurrent, resolveImageUrl }: CanvasCardFaceProps): ReactNode {
  const isPhone = hasPhoneCover(card, meta, useCoverChoice()) && resolveImageUrl !== undefined
  const settings = useViewSettings()
  const isShrunk = isImageShrunk(settings)
  const tags = (
    <>
      {isStart && step === undefined && <StartTag />}
      <StepNumber step={step} />
      {settings.areCodesShown && card.code && (
        <span className="inline-flex shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground group-data-[small]/world:sr-only">
          {card.code}
        </span>
      )}
    </>
  )
  const marks = <CardMarks card={card} changeType={changeType} />
  const details = isCurrent && <CardDetails meta={meta} card={card} isStacked={isPhone} />
  const checks = (
    <div className="flex h-5 shrink-0 items-center [--fm-check:var(--fm-tag)] [--fm-check-icon:1.15em] empty:hidden group-data-[small]/world:sr-only">
      <CardCheckCounts cardId={card.id} isShrunk={isShrunk} />
    </div>
  )

  if (isPhone) {
    return (
      <div className="fm-face flex min-h-0 flex-1 flex-col gap-2">
        <div className="flex min-h-0 flex-1 items-stretch gap-2.5">
          <Screen meta={meta} card={card} resolveImageUrl={resolveImageUrl} className="aspect-[195/422] h-full shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 overflow-hidden">
            <div className="flex min-h-5 flex-wrap items-start justify-between gap-1">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">{tags}</div>
              {marks}
            </div>
            <CardTitle title={card.title} className={cn('keep-words', isShrunk ? SHORT_TITLE : 'line-clamp-4', isShrunk && isCurrent && 'line-clamp-1')} />
            {details}
          </div>
        </div>
        {checks}
      </div>
    )
  }

  return (
    <div className="fm-face flex min-h-0 flex-1 flex-col gap-2">
      <div className="-mb-2 flex h-10 shrink-0 items-center justify-between gap-2 group-data-[zoom=micro]/world:h-14">
        <div className="flex min-w-0 items-center gap-2">
          {tags}
          <div className={cn('min-w-0', isCurrent && 'relative group-data-[small]/world:static has-data-card-details:-top-1')}>
            <CardTitle
              title={card.title}
              className={cn('line-clamp-1 break-all', isCurrent ? 'leading-[1.1]' : 'group-data-[zoom=near]/world:line-clamp-2 group-data-[zoom=near]/world:keep-words')}
            />
            {details}
          </div>
        </div>
        {marks}
      </div>
      <Screen meta={meta} card={card} resolveImageUrl={resolveImageUrl} className="min-h-0 w-full flex-1" />
      {checks}
    </div>
  )
}

function CardTitle({ title, className }: { title: string; className: string }) {
  const isReader = useIsReader()
  return (
    <span
      data-card-title=""
      title={isReader ? title : undefined}
      className={cn(
        'text-(length:--fm-title) leading-[1.18] font-bold tracking-tight text-foreground group-data-[unlinked]/node:text-muted-foreground',
        className,
      )}
    >
      <MapText>{title}</MapText>
    </span>
  )
}

function StartTag() {
  const t = useViewerText()
  return (
    <span
      data-start-card=""
      className="inline-flex shrink-0 items-center rounded-md bg-foreground px-[0.5em] py-[0.15em] text-(length:--fm-tag) leading-tight font-bold whitespace-nowrap text-background group-data-[unlinked]/node:bg-muted group-data-[unlinked]/node:text-muted-foreground"
    >
      {t('startScreen')}
    </span>
  )
}

function CardMarks({ card, changeType }: { card: Card; changeType: CardChange['type'] | undefined }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5 empty:hidden">
      {changeType && <ChangeMark type={changeType} />}
      <span className="group-data-[small]/world:sr-only empty:hidden">
        {changeType ? <DiffStatusBadge type={changeType} className="px-1.5 py-0 text-[11px]" /> : <LifecycleBadge lifecycle={card.lifecycle} />}
      </span>
      <CardProblemMark cardId={card.id} />
    </div>
  )
}

export function ChangeMark({ type, className: place }: { type: CardChange['type']; className?: string }) {
  const { icon: Icon, className } = CHANGE_MARK[type]
  return (
    <span
      aria-hidden
      data-change-mark={type}
      className={cn('hidden size-[1.3em] place-items-center rounded-full text-(length:--fm-tag) text-white group-data-[small]/world:grid', className, place)}
    >
      <Icon className="size-[0.85em]" strokeWidth={3} />
    </span>
  )
}

function CardDetails({ meta, card, isStacked }: { meta: Meta; card: Card; isStacked: boolean }) {
  const isReader = useIsReader()
  const { areWhoAndRouteShown } = useViewSettings()
  const route = routeOf(card, meta, useCoverChoice())
  const who = card.conditions?.who ?? []
  if (isReader || !areWhoAndRouteShown || (!route && who.length === 0)) return null
  return (
    <div
      data-card-details=""
      className={cn(
        'flex min-w-0 gap-1.5 group-data-[small]/world:sr-only',
        isStacked ? 'mt-auto flex-col items-start' : 'mt-1 h-4 items-center group-data-[zoom=near]/world:mt-1.5',
      )}
    >
      {who.length > 0 && (
        <div className="flex shrink-0 items-center gap-1">
          {who.slice(0, 2).map((key) => (
            <AudienceBadge key={key} meta={meta} audienceKey={key} className="py-0 leading-[14px]" />
          ))}
        </div>
      )}
      {route && <span className="max-w-full truncate font-mono text-[11px] leading-4 text-muted-foreground">{route}</span>}
    </div>
  )
}

interface ScreenProps {
  meta: Meta
  card: Card
  className: string
  isDecorative?: boolean
  resolveImageUrl?: (path: string) => string
}

export function Screen({ meta, card, className, isDecorative = false, resolveImageUrl }: ScreenProps) {
  const t = useViewerText()
  const coverChoice = useCoverChoice()
  const cover = pickCover(card, meta, coverChoice)
  const settings = useViewSettings()
  const isShrunk = isImageShrunk(settings)
  const { hasFailed, markFailed } = useFailedImages()
  const [isLongPage, setIsLongPage] = useState(false)
  const frame = cn(
    'rounded-lg border border-black/12 transition-opacity duration-200 group-data-[unlinked]/node:opacity-30 motion-reduce:transition-none dark:border-white/14',
    className,
  )
  if (cover.status !== 'image' || !resolveImageUrl) {
    return <Placeholder reason={cover.status === 'image' ? undefined : cover.status} note={card.subtitle} isIconOnly={isDecorative} isShrunk={isShrunk} className={frame} />
  }
  const src = resolveImageUrl(cover.image)
  if (hasFailed(src)) return <ImageFailed isTiny={isDecorative || (isShrunk && hasPhoneCover(card, meta, coverChoice))} className={cn(frame, 'px-3 keep-words text-(length:--fm-tag) [&>svg]:size-8', isDecorative && 'px-1 [&>svg]:size-6', isShrunk && 'px-1 [&>svg]:size-5')} />
  return (
    <img
      data-card-screen=""
      loading="lazy"
      src={src}
      alt={isDecorative ? '' : t('screenshotOf', { title: card.title })}
      draggable={false}
      onLoad={({ currentTarget: image }) => {
        const box = image.clientHeight / Math.max(1, image.clientWidth)
        setIsLongPage(image.naturalHeight / image.naturalWidth > Math.max(box, PHONE_SCREEN_RATIO) * LONG_PAGE_RATIO)
      }}
      onError={() => markFailed(src)}
      className={cn('bg-muted dark:bg-black/40', isLongPage || settings.imageFit === 'fill' ? 'object-cover object-top' : 'object-contain', frame)}
    />
  )
}

interface PlaceholderProps {
  reason: NoImageReason | undefined
  note?: string
  isIconOnly: boolean
  isShrunk: boolean
  className: string
}

function Placeholder({ reason, note, isIconOnly, isShrunk, className }: PlaceholderProps) {
  const t = useViewerText()
  const Icon = reason ? PLACEHOLDER_ICON[reason] : AppWindow
  const isGuide = reason === 'guide'
  return (
    <div
      data-no-image={reason}
      className={cn(
        className,
        'flex flex-col items-center justify-center px-4 text-center shadow-none',
        isShrunk ? 'gap-1' : 'gap-2',
        isGuide
          ? 'border-transparent bg-accent text-accent-foreground dark:border-transparent'
          : 'border-dashed [border-width:calc(var(--fm-edge)*0.6)] border-zinc-400 bg-muted/60 text-muted-foreground dark:border-zinc-500',
      )}
    >
      <Icon aria-hidden className={isShrunk ? 'size-5' : isIconOnly ? 'size-6' : 'size-8'} strokeWidth={1.75} />
      {reason && <span className={cn('text-(length:--fm-tag) leading-tight font-semibold', isIconOnly && 'sr-only')}>{t(reason)}</span>}
      {isGuide && note && !isIconOnly && <span className={cn('text-[13px] leading-snug group-data-[small]/world:sr-only', isShrunk ? 'line-clamp-1' : 'line-clamp-2')}><MapText>{note}</MapText></span>}
    </div>
  )
}
