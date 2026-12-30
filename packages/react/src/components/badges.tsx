import type { ReactNode } from 'react'
import type { CardChange, Lifecycle, Meta, FlowChange } from '@featuremap/schema/browser'
import { AnimatedBadge, type AnimatedBadgeStatus } from '../ui/animated-badge'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { NoImageReason } from '../model/cover'

const AUDIENCE_TONE_CLASSES: Record<string, string> = {
  neutral: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-white/10 dark:text-zinc-200 dark:border-white/12',
  sky: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/25',
  violet: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-400/25',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25',
  amber: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/25',
  rose: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/25',
}

const AUDIENCE_DOT_CLASSES: Record<string, string> = {
  neutral: 'bg-zinc-500 dark:bg-zinc-300',
  sky: 'bg-sky-500 dark:bg-sky-400',
  violet: 'bg-violet-500 dark:bg-violet-400',
  emerald: 'bg-emerald-500 dark:bg-emerald-400',
  amber: 'bg-amber-500 dark:bg-amber-400',
  rose: 'bg-rose-500 dark:bg-rose-400',
}

const COLUMN_TAG_CLASSES: Record<string, string> = {
  figma: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-400/25',
  web: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/25',
  app: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/25',
  image: 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-white/10 dark:text-zinc-300 dark:border-white/15',
}

export function audienceToneClass(meta: Meta, audienceKey: string): string {
  const tone = meta.audiences[audienceKey]?.tone ?? 'neutral'
  return AUDIENCE_TONE_CLASSES[tone] ?? AUDIENCE_TONE_CLASSES.neutral ?? ''
}

export function audienceDotClass(meta: Meta, audienceKey: string): string {
  const tone = meta.audiences[audienceKey]?.tone ?? 'neutral'
  return AUDIENCE_DOT_CLASSES[tone] ?? AUDIENCE_DOT_CLASSES.neutral ?? ''
}

export function columnTagClass(kind: string): string {
  return COLUMN_TAG_CLASSES[kind] ?? COLUMN_TAG_CLASSES.image ?? ''
}

export function AudienceBadge({ meta, audienceKey, className }: { meta: Meta; audienceKey: string; className?: string }): ReactNode {
  const label = meta.audiences[audienceKey]?.label ?? audienceKey
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight',
        audienceToneClass(meta, audienceKey),
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', audienceDotClass(meta, audienceKey))} />
      <MapText>{label}</MapText>
    </span>
  )
}

const DIFF_META: Record<
  CardChange['type'],
  { status: AnimatedBadgeStatus; className: string }
> = {
  added: {
    status: 'success',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  changed: {
    status: 'warning',
    className:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300',
  },
  removed: {
    status: 'danger',
    className:
      'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300',
  },
}

export function DiffStatusBadge({
  type,
  suffix,
  className,
}: {
  type: CardChange['type']
  suffix?: string
  className?: string
}): ReactNode {
  const t = useViewerText()
  const config = DIFF_META[type]
  const text = suffix ? `${t(type)} ${suffix}` : t(type)
  return (
    <AnimatedBadge
      status={config.status}
      size="sm"
      showIcon
      // Layout animation measures page coordinates, so a panned, zoomed or scrolled parent makes the badge drift off its card.
      layout={false}
      className={cn('border font-semibold whitespace-nowrap', config.className, className)}
    >
      {text}
    </AnimatedBadge>
  )
}

export function WithoutImage({ reason, children }: { reason: NoImageReason; children: ReactNode }): ReactNode {
  const t = useViewerText()
  return (
    <div className="relative">
      <div className="opacity-45">{children}</div>
      <span className="pointer-events-none absolute inset-0 grid place-items-center">
        <span className="rounded-md border border-border-strong bg-card px-2 py-1 text-[11px] leading-tight font-semibold whitespace-nowrap text-foreground shadow-xs">
          {t(reason)}
        </span>
      </span>
    </div>
  )
}

export function LifecycleBadge({ lifecycle }: { lifecycle: Lifecycle | undefined }): ReactNode {
  const t = useViewerText()
  const status = lifecycle?.status
  if (!status || status === 'active') return null
  if (status === 'draft') {
    return (
      <span className="inline-flex items-center rounded-full border border-dashed border-border-strong bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        {t('draft')}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300">
      {t('deprecated')}
    </span>
  )
}

export function flowDotClass(change: FlowChange | undefined): string {
  if (!change) return 'bg-border-strong'
  if (change.type === 'added') return 'bg-emerald-500'
  if (change.type === 'removed') return 'bg-rose-500'
  const hasAddedCard = change.cards.some((card) => card.type === 'added')
  const hasChangedCard = change.cards.some((card) => card.type === 'changed')
  if (hasAddedCard) return 'bg-emerald-500'
  if (hasChangedCard) return 'bg-amber-500'
  return 'bg-rose-500'
}
