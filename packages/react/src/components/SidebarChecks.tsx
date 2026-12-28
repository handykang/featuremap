import type { ShownCheck } from '@featuremap/schema/browser'
import { ListChecks } from 'lucide-react'
import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { CheckCounts } from './CheckMarks'

export interface SidebarChecksProps {
  checks: readonly ShownCheck[]
  problemCount: number
  onlyProblems: boolean
  onToggleOnlyProblems: () => void
}

export function SidebarChecks({ checks, problemCount, onlyProblems, onToggleOnlyProblems }: SidebarChecksProps): ReactNode {
  const t = useViewerText()
  return (
    <div>
      <div className="mb-2 px-2 text-[10.5px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">{t('checks')}</div>
      <CheckCounts checks={checks} className="mb-2.5 flex-wrap px-2" />
      <div className="px-1">
        <button
          type="button"
          aria-pressed={onlyProblems}
          disabled={problemCount === 0 && !onlyProblems}
          onClick={onToggleOnlyProblems}
          className={cn(
            'flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
            onlyProblems
              ? 'border-indigo-300 bg-accent text-accent-foreground dark:border-indigo-400/40'
              : 'border-border bg-muted/50 text-secondary-foreground hover:bg-muted',
          )}
        >
          <span className="inline-flex items-center gap-1.5">
            <ListChecks aria-hidden className="size-3.5" />
            {t('problemsOnly')}
            <span className="font-mono text-[10.5px] tabular-nums">{problemCount}</span>
          </span>
          <span className="font-mono text-[10px]">{onlyProblems ? t('on') : t('off')}</span>
        </button>
        <p className="mt-1.5 px-1 text-[10.5px] leading-snug text-muted-foreground">{t('problemsHint')}</p>
      </div>
    </div>
  )
}
