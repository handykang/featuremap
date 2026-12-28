import { ImageOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { useFailedImages } from '../lib/hooks/use-failed-images'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'

export interface CardImageProps {
  src: string
  alt: string
  isLazy?: boolean
  isTiny?: boolean
  className?: string
}

export function CardImage({ src, alt, isLazy = false, isTiny = false, className }: CardImageProps): ReactNode {
  const { hasFailed, markFailed } = useFailedImages()
  if (hasFailed(src)) return <ImageFailed isTiny={isTiny} className={className} />
  return (
    <img
      loading={isLazy ? 'lazy' : undefined}
      src={src}
      alt={alt}
      draggable={false}
      onError={() => markFailed(src)}
      className={cn('object-cover object-top', className)}
    />
  )
}

export function ImageFailed({ isTiny = false, className }: { isTiny?: boolean; className?: string }): ReactNode {
  const t = useViewerText()
  return (
    <span
      data-image-failed=""
      title={t('imageFailed')}
      className={cn(
        'flex flex-col items-center justify-center gap-1 bg-amber-50 text-center text-[11px] leading-tight font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
        className,
      )}
    >
      <ImageOff aria-hidden className="size-4 shrink-0" />
      <span className={isTiny ? 'sr-only' : undefined}>{t('imageFailed')}</span>
    </span>
  )
}
