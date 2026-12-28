import type { Flow, Meta } from '@featuremap/schema/browser'
import { useMemo, type ReactNode } from 'react'
import { useCoverChoice } from '../lib/cover'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { summarizeFlows } from '../model/card-navigator'
import { CanvasLocation } from './CanvasLocation'

const NO_CHANGES: ReadonlyMap<string, never> = new Map<string, never>()

export function ReaderFlowMenu({
  meta,
  flows,
  storyFlows,
  selectedFlowId,
  resolveImageUrl,
  onSelectFlow,
}: {
  meta: Meta
  flows: readonly Flow[]
  storyFlows: readonly Flow[]
  selectedFlowId: string
  resolveImageUrl?: (path: string) => string
  onSelectFlow: (flowId: string) => void
}): ReactNode {
  const t = useViewerText()
  const coverChoice = useCoverChoice()
  const [flowSummaries, storySummaries] = useMemo(
    () => [flows, storyFlows].map((group) => summarizeFlows(group, NO_CHANGES, meta, t, coverChoice)),
    [flows, storyFlows, meta, t, coverChoice],
  )
  return (
    <CanvasLocation
      meta={meta}
      flows={flowSummaries ?? []}
      storyFlows={storySummaries}
      totalCards={flows.reduce((sum, { cards }) => sum + cards.length, 0)}
      currentFlowId={selectedFlowId}
      currentCard={undefined}
      resolveImageUrl={resolveImageUrl}
      onSelectFlow={onSelectFlow}
    />
  )
}
