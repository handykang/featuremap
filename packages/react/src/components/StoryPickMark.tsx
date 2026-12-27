import type { ReactNode } from 'react'
import { Info } from 'lucide-react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'

export function StoryPickMark({ number, className }: { number: number | undefined; className?: string }): ReactNode {
  const t = useViewerText()
  return (
    <span
      data-story-number={number}
      className={cn(
        'pointer-events-none grid size-6 shrink-0 place-items-center rounded-full border-2 text-[11px] font-bold tabular-nums shadow-sm',
        number === undefined ? 'border-border-strong bg-card' : 'border-card bg-primary text-primary-foreground',
        className,
      )}
    >
      {number !== undefined && (
        <>
          <span className="sr-only">{t('step')} </span>
          {number}
        </>
      )}
    </span>
  )
}

export function StoryDetailsButton({
  title,
  className,
  style,
  onClick,
}: {
  title: string
  className?: string
  style?: React.CSSProperties
  onClick: () => void
}): ReactNode {
  const t = useViewerText()
  return (
    <button
      type="button"
      data-canvas-ui="true"
      aria-label={t('detailsOf', { title })}
      style={style}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className={cn(
        'grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-card text-secondary-foreground shadow-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <Info className="size-4" />
    </button>
  )
}
