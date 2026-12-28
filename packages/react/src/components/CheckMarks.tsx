import type { ShownCheck } from '@featuremap/schema/browser'
import { FileQuestion, History, OctagonMinus, SquareCheck, SquareDashed, SquareX, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCardChecks } from '../lib/checks'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { countCheckMarks, type CheckMark } from '../model/checks'
import type { ViewerTextKey } from '../model/viewer-text'

const MOST_LABELS_ON_CARD = 3

const MARKS: Record<CheckMark, { icon: LucideIcon; label: ViewerTextKey; className: string }> = {
  passed: { icon: SquareCheck, label: 'checkPassed', className: 'text-emerald-700 dark:text-emerald-300' },
  failed: { icon: SquareX, label: 'checkFailed', className: 'text-rose-700 dark:text-rose-300' },
  blocked: { icon: OctagonMinus, label: 'checkBlocked', className: 'text-violet-700 dark:text-violet-300' },
  unverified: { icon: SquareDashed, label: 'checkUnverified', className: 'text-secondary-foreground' },
  stale: { icon: History, label: 'checkStale', className: 'text-amber-800 dark:text-amber-300' },
  unknownFreshness: { icon: FileQuestion, label: 'checkUnknownFreshness', className: 'text-muted-foreground' },
}

export function CheckLabel({ mark, count, isLabelHidden = false }: { mark: CheckMark; count?: number; isLabelHidden?: boolean }): ReactNode {
  const t = useViewerText()
  const { icon: Icon, label, className } = MARKS[mark]
  return (
    <span data-check-mark={mark} title={t(label)} className={cn('inline-flex shrink-0 items-center gap-1 text-[10.5px] leading-tight font-semibold whitespace-nowrap tabular-nums', className)}>
      <Icon aria-hidden className="size-3" />
      <span className={isLabelHidden ? 'sr-only' : undefined}>{t(label)}</span>
      {count !== undefined && <span>{count}</span>}
    </span>
  )
}

export function CheckCounts({ checks, mostLabels = Infinity, className }: { checks: readonly ShownCheck[]; mostLabels?: number; className?: string }): ReactNode {
  const counts = countCheckMarks(checks)
  return (
    <div className={cn('flex items-center gap-x-2.5 gap-y-1', className)}>
      {counts.map(({ mark, count }) => (
        <CheckLabel key={mark} mark={mark} count={count} isLabelHidden={counts.length > mostLabels} />
      ))}
    </div>
  )
}

export function CardCheckCounts({ cardId }: { cardId: string }): ReactNode {
  const t = useViewerText()
  const checks = useCardChecks(cardId)
  if (!checks) return null
  if (checks.length === 0) return <div className="text-[10.5px] leading-tight text-muted-foreground">{t('noScenarios')}</div>
  return <CheckCounts checks={checks} mostLabels={MOST_LABELS_ON_CARD} />
}
