import type { Card, Column, Meta, View } from '@featuremap/schema/browser'
import { useMemo, useState } from 'react'
import { ZoomIn } from 'lucide-react'
import {
  ImageViewer,
  ImageViewerContent,
  type LightboxImage,
} from '../ui/morphing-lightbox'
import { useFailedImages } from '../lib/hooks/use-failed-images'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useViewSettings } from '../lib/view-settings'
import { cn } from '../lib/utils'
import { columnTagClass, WithoutImage } from './badges'
import { ImageFailed } from './CardImage'
import { ShotInfo } from './ShotInfo'
import { surfaceName, WireframeMock } from './WireframeMock'
import type { ViewerText } from '../model/viewer-text'

type DeviceFrame = 'desktop' | 'tablet' | 'mobile'

const FRAME_WIDTH: Record<DeviceFrame, number> = { desktop: 400, tablet: 280, mobile: 168 }
const FRAME_MAX_HEIGHT: Record<DeviceFrame, number> = { desktop: 300, tablet: 360, mobile: 380 }

export function resolveFrame(column: Column, metaFrame: Meta['frame'] | undefined): DeviceFrame {
  const frame = column.frame ?? metaFrame ?? 'desktop'
  return frame === 'phone' ? 'mobile' : frame
}

export interface ScreenSurfaceGridProps {
  card: Card
  columns: Column[]
  metaFrame?: Meta['frame']
  resolveImageUrl?: (path: string) => string
}

function resolveViewMeta(column: Column, view: View | null | undefined, text: ViewerText): string {
  if (view === null) return text('notApplicable')
  if (view?.node) return text('nodeId', { id: view.node })
  if (view?.path) return view.path
  if (view?.note) return view.note
  return surfaceName(column.kind, text)
}

export function ScreenSurfaceGrid({ card, columns, metaFrame, resolveImageUrl }: ScreenSurfaceGridProps) {
  const t = useViewerText()
  const { areWhoAndRouteShown } = useViewSettings()
  const { hasFailed, markFailed } = useFailedImages()
  const [lightboxId, setLightboxId] = useState<string | null>(null)

  const resolvedImages = useMemo(() => {
    const entries: Array<{ columnKey: string; image: LightboxImage }> = []
    if (!resolveImageUrl) return entries
    for (const column of columns) {
      const raw = card.views?.[column.key]?.image
      if (!raw) continue
      const url = resolveImageUrl(raw)
      if (!url || hasFailed(url)) continue
      entries.push({
        columnKey: column.key,
        image: {
          id: `${card.id}-${column.key}`,
          src: url,
          alt: `${card.title} (${column.label})`,
          caption: `${card.code ? `${card.code} · ` : ''}${card.title} — ${column.label}`,
          width: 780,
          height: 520,
        },
      })
    }
    return entries
  }, [card, columns, hasFailed, resolveImageUrl])

  const imageByColumn = useMemo(
    () => new Map(resolvedImages.map((entry) => [entry.columnKey, entry.image])),
    [resolvedImages],
  )

  return (
    <ImageViewer
      images={resolvedImages.map((entry) => entry.image)}
      value={lightboxId}
      onValueChange={setLightboxId}
      label={t('screenshotsOf', { title: card.title })}
    >
      <div className="flex flex-wrap items-start gap-2.5">
        {columns.map((column) => {
          const givenView = card.views?.[column.key]
          const view = givenView && !areWhoAndRouteShown ? { ...givenView, path: undefined } : givenView
          const realImage = imageByColumn.get(column.key)
          const isExplicitNull = view === null
          const hasBrokenImage = Boolean(view?.image && resolveImageUrl && !realImage)
          const frame = resolveFrame(column, metaFrame)

          return (
            <div
              key={column.key}
              data-frame={frame}
              style={{ width: FRAME_WIDTH[frame] + 16 }}
              className="flex max-w-full min-w-0 flex-col gap-2 rounded-[10px] border border-border bg-background/70 p-2 dark:bg-white/[0.02]"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-secondary-foreground">
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center rounded border px-1 py-px font-mono text-[9.5px] font-bold leading-none',
                      columnTagClass(column.kind),
                    )}
                  >
                    {column.short ?? column.label.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="truncate"><MapText>{column.label}</MapText></span>
                </span>
                <span className="truncate font-mono text-[10px] text-muted-foreground">
                  {resolveViewMeta(column, view, t)}
                </span>
              </div>

              {isExplicitNull ? (
                <div className="fm-hatched flex h-[118px] items-center justify-center rounded-lg border border-dashed border-border-strong text-[11px] font-medium text-muted-foreground">
                  {t('notOn', { surface: column.label })}
                </div>
              ) : realImage ? (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    setLightboxId(realImage.id)
                  }}
                  className="group relative flex w-full items-start justify-center overflow-hidden rounded-lg border border-black/10 bg-muted/40 dark:border-white/10"
                >
                  <img
                    src={realImage.src}
                    alt={realImage.alt}
                    onError={() => {
                      markFailed(realImage.src)
                    }}
                    style={{ maxHeight: FRAME_MAX_HEIGHT[frame] }}
                    className="block h-auto w-auto max-w-full object-contain"
                  />
                  <span className="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                    <ZoomIn className="size-3" />
                    {t('zoom')}
                  </span>
                </button>
              ) : hasBrokenImage ? (
                <ImageFailed className="h-[118px] w-full rounded-lg border border-border" />
              ) : view?.image ? (
                <WireframeMock card={card} column={column} view={view} />
              ) : (
                <WithoutImage reason={card.kind === 'guide' ? 'guide' : 'notCaptured'}>
                  <WireframeMock card={card} column={column} view={view} />
                </WithoutImage>
              )}
              {view?.image && view.shot && <ShotInfo shot={view.shot} />}
            </div>
          )
        })}
      </div>
      {resolvedImages.length > 0 && <ImageViewerContent />}
    </ImageViewer>
  )
}
