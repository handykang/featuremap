import type { Meta } from '@featuremap/schema/browser'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useCoverChoice } from '../lib/cover'
import { useFailedImages } from '../lib/hooks/use-failed-images'
import { JoinedMapTexts, MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { listCardImages, pickCover } from '../model/cover'
import type { ReaderNext, ReaderPlace } from '../model/reader'
import { Drawer } from '../ui/drawer'
import { ImageViewer, ImageViewerContent } from '../ui/morphing-lightbox'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { ImageFailed } from './CardImage'
import { CardThumbnail } from './CardThumbnail'

export const READER_CARD_WIDTH = 640

export interface ReaderCardProps {
  meta: Meta
  place: ReaderPlace | null
  position: number
  total: number
  nextPlaces: readonly ReaderNext[]
  resolveImageUrl?: (path: string) => string
  onShow: (place: ReaderPlace) => void
  onStep: (step: 1 | -1) => void
  onClose: () => void
}

export function ReaderCard({ place, onClose, ...content }: ReaderCardProps) {
  const t = useViewerText()
  return (
    <Drawer
      open={place !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
      ariaLabel={place?.card.title ?? t('screenDetails')}
      backdropClassName="top-[calc(3.5rem+env(safe-area-inset-top))] h-auto bg-black/8 dark:bg-black/35 backdrop-blur-none"
      className="top-[calc(3.5rem+env(safe-area-inset-top))] h-auto w-full max-w-[640px] bg-card pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] text-card-foreground max-sm:max-w-none max-sm:rounded-none max-sm:border-0"
    >
      {place && <ReaderCardContent {...content} place={place} onClose={onClose} />}
    </Drawer>
  )
}

function ReaderCardContent({
  meta,
  place: { flow, card },
  position,
  total,
  nextPlaces,
  resolveImageUrl,
  onShow,
  onStep,
  onClose,
}: ReaderCardProps & { place: ReaderPlace }) {
  const t = useViewerText()
  const [isZoomed, setIsZoomed] = useState(false)
  const isLast = position === total - 1
  const { what, when, where } = card.conditions ?? {}
  const titleRef = useRef<HTMLHeadingElement>(null)
  const shownCardId = useRef(card.id)

  useEffect(() => {
    if (shownCardId.current === card.id) return
    shownCardId.current = card.id
    const hasLostFocus = document.activeElement === document.body
    if (hasLostFocus) titleRef.current?.focus()
  }, [card.id])

  useEffect(() => {
    if (isZoomed) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest('input, [role="tablist"]')) return
      if (event.key === 'ArrowRight' && !isLast) onStep(1)
      else if (event.key === 'ArrowLeft' && position > 0) onStep(-1)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isZoomed, isLast, position, onStep])

  return (
    <>
      <header className="flex shrink-0 items-start justify-between gap-3 px-6 pt-5 pb-4 max-sm:px-4 max-sm:pt-4 max-sm:pb-3">
        <div className="min-w-0" aria-live="polite">
          <p className="truncate text-[12.5px] font-medium text-muted-foreground"><MapText>{flow.title}</MapText></p>
          <h2 ref={titleRef} tabIndex={-1} className="mt-0.5 outline-none text-[21px] leading-tight font-bold tracking-tight text-balance keep-words"><MapText>{card.title}</MapText></h2>
          {card.subtitle && <p className="mt-1 text-[14px] text-muted-foreground keep-words"><MapText>{card.subtitle}</MapText></p>}
        </div>
        <button
          type="button"
          aria-label={t('readerClose')}
          onClick={onClose}
          className="-mt-1 -mr-1.5 inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-5" />
        </button>
      </header>

      <div key={card.id} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 max-sm:px-4">
        <ReaderCardImages
          meta={meta}
          place={{ flow, card }}
          resolveImageUrl={resolveImageUrl}
          isZoomed={isZoomed}
          onZoomChange={setIsZoomed}
        />
        {what && <Section title={t('readerWhat')}><MapText>{what}</MapText></Section>}
        {when && <Section title={t('readerWhen')}><MapText>{when}</MapText></Section>}
        {where && <Section title={t('readerWhere')}><MapText>{where}</MapText></Section>}
        {nextPlaces.length > 0 && (
          <Section title={t('readerNext')}>
            <ul className="-mx-2 mt-0.5">
              {nextPlaces.map((next) => (
                <li key={next.card.id}>
                  <NextButton meta={meta} next={next} resolveImageUrl={resolveImageUrl} onClick={() => onShow(next)} />
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-6 py-3 max-sm:px-4">
        <StepButton isUnavailable={position === 0} onClick={() => onStep(-1)}>
          <ChevronLeft className="size-4" />
          {t('readerPrevious')}
        </StepButton>
        <span data-testid="reader-position" className="text-[13px] font-medium tabular-nums text-muted-foreground">
          {position + 1} / {total}
        </span>
        <StepButton isPrimary onClick={isLast ? onClose : () => onStep(1)}>
          {t(isLast ? 'readerDone' : 'readerForward')}
          {!isLast && <ChevronRight className="size-4" />}
        </StepButton>
      </footer>
    </>
  )
}

function ReaderCardImages({
  meta,
  place: { card },
  resolveImageUrl,
  isZoomed,
  onZoomChange,
}: {
  meta: Meta
  place: ReaderPlace
  resolveImageUrl?: (path: string) => string
  isZoomed: boolean
  onZoomChange: (isZoomed: boolean) => void
}) {
  const t = useViewerText()
  const [columnKey, setColumnKey] = useState<string | null>(null)
  const [size, setSize] = useState({ width: 1280, height: 800 })
  const { hasFailed, markFailed } = useFailedImages()
  const coverChoice = useCoverChoice()
  const images = listCardImages(card, meta, coverChoice.isPhone)
  const cover = pickCover(card, meta, columnKey === null ? coverChoice : { columnKey })
  if (cover.status !== 'image' || !resolveImageUrl) return null

  const src = resolveImageUrl(cover.image)
  const alt = t('screenshotOf', { title: card.title })
  const lightbox = { id: src, src, alt, caption: card.title, ...size }
  return (
    <ImageViewer images={[lightbox]} value={isZoomed ? src : null} onValueChange={(id) => onZoomChange(id !== null)} label={alt}>
      {images.length > 1 && (
        <Tabs value={cover.column.key} onValueChange={setColumnKey} variant="segment" className="mb-3">
          <TabsList aria-label={t('screen')} className="h-9 rounded-xl bg-muted p-0.5">
            {images.map(({ column }) => (
              <TabsTrigger key={column.key} value={column.key} className="h-8 rounded-[10px] px-3 text-[13px] font-medium">
                <MapText>{column.label}</MapText>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      {hasFailed(src) ? (
        <ImageFailed className="h-44 w-full rounded-2xl border border-border text-[13px]" />
      ) : (
        <button
          type="button"
          aria-label={`${alt}, ${t('zoomIn')}`}
          onClick={() => onZoomChange(true)}
          className="flex w-full cursor-zoom-in justify-center overflow-hidden rounded-2xl border border-border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img
            src={src}
            alt={alt}
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
              if (naturalWidth > 0 && naturalHeight > 0) setSize({ width: naturalWidth, height: naturalHeight })
            }}
            onError={() => markFailed(src)}
            className="block h-auto max-h-[56dvh] w-auto max-w-full object-contain"
          />
        </button>
      )}
      <ImageViewerContent />
    </ImageViewer>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="text-[13px] font-semibold text-muted-foreground">{title}</h3>
      <div className="mt-1 text-[15px] leading-relaxed whitespace-pre-line keep-words">{children}</div>
    </section>
  )
}

function NextButton({
  meta,
  next: { card, labels },
  resolveImageUrl,
  onClick,
}: {
  meta: Meta
  next: ReaderNext
  resolveImageUrl?: (path: string) => string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CardThumbnail isTiny meta={meta} card={card} resolveImageUrl={resolveImageUrl} className="h-11 w-[68px] shrink-0" />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block text-[14.5px] font-semibold tracking-tight"><MapText>{card.title}</MapText></span>
        {labels.length > 0 && <span className="block text-[13px] text-muted-foreground"><JoinedMapTexts texts={labels} separator=" · " /></span>}
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </button>
  )
}

function StepButton({
  isPrimary = false,
  isUnavailable = false,
  children,
  onClick,
}: {
  isPrimary?: boolean
  isUnavailable?: boolean
  children: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={isUnavailable}
      onClick={onClick}
      className={cn(
        'inline-flex h-10 min-w-24 items-center justify-center gap-1 rounded-xl px-3.5 text-[14px] font-semibold outline-none transition-[background-color,opacity,scale] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] disabled:opacity-35',
        isPrimary ? 'bg-primary text-primary-foreground hover:opacity-90' : 'text-secondary-foreground hover:bg-muted',
      )}
    >
      {children}
    </button>
  )
}
