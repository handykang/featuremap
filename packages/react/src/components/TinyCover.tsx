import type { ReactNode } from 'react'
import type { Card, Meta } from '@featuremap/schema/browser'
import { useCoverChoice } from '../lib/cover'
import { cn } from '../lib/utils'
import { pickCover } from '../model/cover'
import { CardImage } from './CardImage'

export interface TinyCoverProps {
  meta: Meta
  card: Card | undefined
  resolveImageUrl?: (path: string) => string
  className?: string
}

export function TinyCover({ meta, card, resolveImageUrl, className }: TinyCoverProps): ReactNode {
  const choice = useCoverChoice()
  const cover = card && pickCover(card, meta, choice)
  if (cover?.status === 'image' && resolveImageUrl) {
    return <CardImage isTiny src={resolveImageUrl(cover.image)} alt="" className={className} />
  }
  return (
    <span aria-hidden className={cn('grid place-items-center bg-muted font-mono text-[11px] font-semibold text-muted-foreground', className)}>
      {card?.code ?? '–'}
    </span>
  )
}
