import type { CardChange } from '@featuremap/schema/browser'

export type ChangeType = CardChange['type']

export const NODE_RING: Record<ChangeType | 'current' | 'plain', string> = {
  current:
    'border-(--fm-current) ring-2 ring-(--fm-current)/35 shadow-[0_0_28px_color-mix(in_srgb,var(--fm-glow)_22%,transparent)] dark:ring-(--fm-current)/45 dark:shadow-[0_0_34px_color-mix(in_srgb,var(--fm-glow)_30%,transparent)]',
  added:
    'border-emerald-400/80 ring-2 ring-emerald-500/18 shadow-[0_0_26px_rgba(16,185,129,0.16)] dark:border-emerald-400/70 dark:ring-emerald-400/25 dark:shadow-[0_0_30px_rgba(16,185,129,0.22)]',
  changed:
    'border-amber-400/85 ring-2 ring-amber-500/18 shadow-[0_0_26px_rgba(245,158,11,0.18)] dark:border-amber-400/75 dark:ring-amber-400/28 dark:shadow-[0_0_32px_rgba(245,158,11,0.24)]',
  removed: 'border-dashed border-rose-400/80 ring-2 ring-rose-500/15 dark:border-rose-400/70 dark:ring-rose-400/20',
  plain: 'border-border shadow-sm hover:border-border-strong',
}

export const CURRENT_OUTLINE = 'outline-solid outline-(--fm-current) [outline-width:var(--fm-edge-on)]'

export const DIMMED = 'opacity-15'

export type NodeFade = 'none' | 'unlinked' | 'spotlight' | 'replay-stop' | 'replay-other'

export const NODE_FADE: Record<NodeFade, string | null> = {
  none: null,
  unlinked: null,
  spotlight: DIMMED,
  'replay-stop': 'transition-none opacity-[calc(1-0.4*var(--fm-replay-stops,1))]',
  'replay-other': 'transition-none opacity-[calc(1-0.8*var(--fm-replay-others,1))]',
}
