import type { Flow, FlowChange } from '@featuremap/schema/browser'
import type { ReactNode } from 'react'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { formatFlowSize } from '../model/card-navigator'
import { flowDotClass } from './badges'

export function SidebarStories({
  storyFlows,
  selectedFlowId,
  flowChangesById,
  onSelectFlow,
}: {
  storyFlows: readonly Flow[]
  selectedFlowId: string
  flowChangesById: ReadonlyMap<string, FlowChange>
  onSelectFlow: (flowId: string) => void
}): ReactNode {
  const t = useViewerText()
  return (
    <ul className="space-y-0.5">
      {storyFlows.map((flow) => {
        const isActive = flow.id === selectedFlowId
        return (
          <li key={flow.id}>
            <button
              type="button"
              aria-current={isActive || undefined}
              onClick={() => onSelectFlow(flow.id)}
              className={cn(
                'flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]',
                isActive ? 'bg-muted text-foreground' : 'text-secondary-foreground hover:bg-muted/70 hover:text-foreground',
              )}
            >
              <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', flowDotClass(flowChangesById.get(flow.id)))} />
              <span className="min-w-0 flex-1">
                <span className={cn('block text-[12.5px] keep-words', isActive ? 'font-semibold' : 'font-medium')}><MapText>{flow.title}</MapText></span>
                {flow.subtitle && <span className="block text-[11.5px] text-muted-foreground keep-words"><MapText>{flow.subtitle}</MapText></span>}
              </span>
              <span className="mt-0.5 shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatFlowSize(flow, t)}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
