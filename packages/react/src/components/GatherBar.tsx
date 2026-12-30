import { Move } from 'lucide-react'
import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'

export function GatherBar({ count, isOtherFlowPressed, onDone }: { count: number; isOtherFlowPressed: boolean; onDone: () => void }): ReactNode {
  const t = useViewerText()
  return (
    <div
      data-gather-bar=""
      className="pointer-events-auto flex min-h-10 max-w-full items-center gap-2.5 rounded-xl border border-primary bg-card py-1 pr-1 pl-3 text-[12.5px] shadow-lg"
    >
      <Move aria-hidden className="size-4 shrink-0 text-primary" />
      <span role="status" className="flex min-w-0 flex-wrap items-baseline gap-x-2 leading-tight">
        <span className="font-semibold whitespace-nowrap tabular-nums">{t('gatheredCount', { count })}</span>
        <span className={isOtherFlowPressed ? 'keep-words font-medium text-destructive' : 'keep-words text-muted-foreground'}>
          {t(isOtherFlowPressed ? 'gatherOneFlow' : 'gatherHint')}
        </span>
      </span>
      <button
        type="button"
        onClick={onDone}
        className="h-8 shrink-0 cursor-pointer rounded-lg bg-primary px-3 font-semibold whitespace-nowrap text-primary-foreground outline-none transition-[scale] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] motion-reduce:transition-none pointer-coarse:h-10"
      >
        {t('gatherDone')}
      </button>
    </div>
  )
}
