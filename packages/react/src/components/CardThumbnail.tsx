import type { ReactNode } from 'react'
import type { Card, Meta } from '@featuremap/schema/browser'
import { AppWindow } from 'lucide-react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useIsReader } from '../lib/reader'
import { cn } from '../lib/utils'
import { primaryViewImage } from '../model/card-navigator'
import { listReaderImages } from '../model/reader'
import { WireframeMock } from './WireframeMock'

export interface CardThumbnailProps {
  meta: Meta
  card: Card
  resolveImageUrl?: (path: string) => string
  isCompact?: boolean
  className?: string
}

export function CardThumbnail({ meta, card, resolveImageUrl, isCompact = true, className }: CardThumbnailProps): ReactNode {
  const t = useViewerText()
  const isReader = useIsReader()
  const image = isReader ? listReaderImages(card, meta)[0]?.path : primaryViewImage(card, meta)
  if (image && resolveImageUrl) {
    return (
      <img
        src={resolveImageUrl(image)}
        alt={t('screenshotOf', { title: card.title })}
        draggable={false}
        className={cn(
          'w-full rounded-lg border border-black/10 object-cover object-top dark:border-white/10',
          className,
        )}
      />
    )
  }
  if (isReader) {
    return (
      <span
        aria-hidden
        className={cn('grid w-full place-items-center rounded-lg border border-border bg-muted text-muted-foreground', className)}
      >
        <AppWindow className="size-5" />
      </span>
    )
  }
  const column = meta.columns.find((candidate) => candidate.kind === 'web') ?? meta.columns[0]
  if (!column) return null
  return <WireframeMock card={card} column={column} view={card.views?.[column.key]} compact={isCompact} />
}
