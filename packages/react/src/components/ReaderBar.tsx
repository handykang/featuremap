import { Play, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { BrandLink } from './Brand'

export interface ReaderBarProps {
  name: string
  brandLink?: BrandLink
  logoUrl?: string
  languageSelect?: ReactNode
  headerExtra?: ReactNode
  settingsButton?: ReactNode
  onStart: () => void
  onOpenSearch: () => void
}

export function ReaderBar({ name, brandLink, logoUrl, languageSelect, headerExtra, settingsButton, onStart, onOpenSearch }: ReaderBarProps) {
  const t = useViewerText()
  const brand = (
    <>
      {logoUrl && <img src={logoUrl} alt="" className="h-7 w-auto max-w-24 shrink-0 object-contain" />}
      <span className={cn('truncate text-[15px] font-bold tracking-tight', logoUrl && headerExtra && 'max-sm:sr-only')}><MapText>{name}</MapText></span>
    </>
  )
  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 max-md:px-3">
      {brandLink ? (
        <a
          href={brandLink.href}
          aria-label={brandLink.label}
          title={brandLink.label}
          data-testid="brand"
          className="-m-1 flex min-h-10 min-w-0 items-center gap-2 rounded-lg p-1 outline-none transition-opacity hover:opacity-75 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {brand}
        </a>
      ) : (
        <div data-testid="brand" className="flex min-w-0 items-center gap-2">
          {brand}
        </div>
      )}
      <div className="flex shrink-0 items-center gap-2">
        {languageSelect}
        {headerExtra}
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label={t('search')}
          className="inline-flex size-9 items-center justify-center rounded-xl text-secondary-foreground outline-none transition-[background-color,scale] duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] pointer-coarse:size-10"
        >
          <Search className="size-4" />
        </button>
        {settingsButton}
        <button
          type="button"
          onClick={onStart}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 text-[13px] font-semibold whitespace-nowrap text-primary-foreground outline-none transition-[opacity,scale] duration-150 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.97] pointer-coarse:h-10"
        >
          <Play className="size-3.5 fill-current" />
          {t('readerStart')}
        </button>
      </div>
    </header>
  )
}
