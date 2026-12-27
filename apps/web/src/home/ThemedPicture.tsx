import type { Theme } from './entry'
import { mediaUrl } from './media'

export const PHONE_WIDTH = '(max-width: 639px)'

export interface PictureSize {
  width: number
  height: number
}

interface ThemedPictureProps {
  name: string
  alt: string
  size: PictureSize
  phoneSize?: PictureSize
  className?: string
}

const VISIBILITY: Record<Theme, string> = { light: 'dark:hidden', dark: 'hidden dark:block' }

export function ThemedPicture({ name, alt, size, phoneSize, className = '' }: ThemedPictureProps) {
  return (['light', 'dark'] as const).map((theme) => (
    <picture key={theme} className={`block ${VISIBILITY[theme]}`}>
      {phoneSize && (
        <source media={PHONE_WIDTH} srcSet={mediaUrl(`${name}-${theme}-tall.webp`)} {...phoneSize} />
      )}
      <img
        src={mediaUrl(`${name}-${theme}${phoneSize ? '-wide' : ''}.webp`)}
        alt={alt}
        loading="lazy"
        decoding="async"
        {...size}
        className={`h-auto w-full ${className}`}
      />
    </picture>
  ))
}
