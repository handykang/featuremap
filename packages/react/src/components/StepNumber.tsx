import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'

export function StepNumber({ step, className }: { step: number | undefined; className?: string }): ReactNode {
  const t = useViewerText()
  if (step === undefined) return null
  return (
    <span
      data-step-number={step}
      className={cn(
        'grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-foreground px-1 text-[11px] font-bold tabular-nums text-background',
        className,
      )}
    >
      <span className="sr-only">{t('step')} </span>
      {step}
    </span>
  )
}
