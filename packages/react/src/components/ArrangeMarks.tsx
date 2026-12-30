import { Check, Move } from 'lucide-react'
import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'

export type GatherState = 'gathered' | 'open' | 'other-flow'

export type Lift = 'none' | 'alone' | 'together'

export const LIFTED = 'z-30 cursor-grabbing border-(--fm-current) shadow-2xl pointer-events-none'

export const LIFTED_ALONE = 'rotate-1 motion-reduce:rotate-0'

export const OTHER_FLOW = 'opacity-40'

export function GatherMark({ state }: { state: GatherState }): ReactNode {
  if (state === 'other-flow') return null
  const isGathered = state === 'gathered'
  return (
    <span
      aria-hidden
      data-gather-mark={state}
      className={cn(
        'pointer-events-none absolute -top-[0.45em] -right-[0.45em] grid size-[1.5em] place-items-center rounded-[0.35em] border-2 text-(length:--fm-title) shadow-sm',
        isGathered ? 'border-card bg-primary text-primary-foreground' : 'border-border-strong bg-card',
      )}
    >
      {isGathered && <Check className="size-[1em]" strokeWidth={3} />}
    </span>
  )
}

export function MovedMark(): ReactNode {
  const t = useViewerText()
  return (
    <span
      data-moved-mark=""
      title={t('movedCard')}
      className="absolute -top-[0.6em] -right-[0.6em] grid size-[1.45em] place-items-center rounded-full border-2 border-card bg-primary text-(length:--fm-tag) text-primary-foreground shadow-sm"
    >
      <Move aria-hidden className="size-[0.85em]" strokeWidth={2.5} />
      <span className="sr-only">{t('movedCard')}</span>
    </span>
  )
}
