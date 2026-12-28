import type { View } from '@featuremap/schema/browser'
import { CircleCheck, CircleDashed, CircleX, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { ViewerTextKey } from '../model/viewer-text'

type Shot = NonNullable<View['shot']>

const VERIFICATION: Record<NonNullable<Shot['verification']>, { icon: LucideIcon; label: ViewerTextKey; className: string }> = {
  unchecked: { icon: CircleDashed, label: 'shotUnchecked', className: 'text-muted-foreground' },
  verified: { icon: CircleCheck, label: 'shotVerified', className: 'text-emerald-700 dark:text-emerald-300' },
  rejected: { icon: CircleX, label: 'shotRejected', className: 'text-rose-700 dark:text-rose-300' },
}

export function ShotInfo({ shot: { environment, build, capturedAt, verification } }: { shot: Shot }): ReactNode {
  const t = useViewerText()
  const facts = [environment, build && t('buildName', { build }), capturedAt && t('capturedOn', { date: capturedAt })].filter(Boolean)
  if (facts.length === 0 && !verification) return null
  const state = verification && VERIFICATION[verification]
  return (
    <div data-testid="shot-info" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5 text-[10.5px] leading-tight text-muted-foreground tabular-nums">
      {state && (
        <span className={cn('inline-flex items-center gap-1 font-semibold whitespace-nowrap', state.className)}>
          <state.icon aria-hidden className="size-3" />
          {t(state.label)}
        </span>
      )}
      {facts.map((fact) => (
        <span key={fact} className="max-w-full break-words">
          {fact}
        </span>
      ))}
    </div>
  )
}
