import type { Card, Meta } from '@featuremap/schema/browser'
import { cn } from '../lib/utils'
import { primaryViewImage } from '../model/card-navigator'
import { WireframeMock } from './WireframeMock'

export interface CardThumbnailProps {
  meta: Meta
  card: Card
  resolveImageUrl?: (path: string) => string
  isCompact?: boolean
  className?: string
}

export function CardThumbnail({ meta, card, resolveImageUrl, isCompact = true, className }: CardThumbnailProps) {
  const image = primaryViewImage(card, meta)
  if (image && resolveImageUrl) {
    return (
      <img
        src={resolveImageUrl(image)}
        alt={`${card.title} screenshot`}
        draggable={false}
        className={cn(
          'w-full rounded-lg border border-black/10 object-cover object-top dark:border-white/10',
          className,
        )}
      />
    )
  }
  const column = meta.columns.find((candidate) => candidate.kind === 'web') ?? meta.columns[0]
  if (!column) return null
  return <WireframeMock card={card} column={column} view={card.views?.[column.key]} compact={isCompact} />
}
