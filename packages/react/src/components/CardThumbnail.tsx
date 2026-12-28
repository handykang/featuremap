import type { ReactNode } from 'react'
import type { Card, Meta } from '@featuremap/schema/browser'
import { AppWindow } from 'lucide-react'
import { useCoverChoice } from '../lib/cover'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useIsReader } from '../lib/reader'
import { cn } from '../lib/utils'
import { pickCover } from '../model/cover'
import { WithoutImage } from './badges'
import { CardImage } from './CardImage'
import { WireframeMock } from './WireframeMock'

export interface CardThumbnailProps {
  meta: Meta
  card: Card
  resolveImageUrl?: (path: string) => string
  isCompact?: boolean
  isTiny?: boolean
  className?: string
}

export function CardThumbnail({ meta, card, resolveImageUrl, isCompact = true, isTiny, className }: CardThumbnailProps): ReactNode {
  const t = useViewerText()
  const isReader = useIsReader()
  const cover = pickCover(card, meta, useCoverChoice())
  if (cover.status === 'image' && resolveImageUrl) {
    return (
      <CardImage
        isLazy
        isTiny={isTiny}
        src={resolveImageUrl(cover.image)}
        alt={t('screenshotOf', { title: card.title })}
        className={cn('w-full rounded-lg border border-black/10 dark:border-white/10', className)}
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
  if (!cover.column) return null
  const wireframe = <WireframeMock card={card} column={cover.column} view={cover.view} compact={isCompact} />
  return cover.status === 'image' ? wireframe : <WithoutImage reason={cover.status}>{wireframe}</WithoutImage>
}
