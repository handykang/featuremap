import type { CardChange, Flow, FlowUse, Meta, UseChange } from '@featuremap/schema/browser'
import { ArrowUpRight, Component } from 'lucide-react'
import type { ReactNode } from 'react'
import type { StoryPicking } from '../lib/hooks/use-storyline'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { MapText } from '../lib/map-text'
import { cn } from '../lib/utils'
import type { UseRef } from '../model/deep-link'
import { cardKey } from '../model/versions'
import { DiffStatusBadge } from './badges'
import { CardThumbnail } from './CardThumbnail'
import { ReusedMark } from './ReusedMark'
import { StoryPickMark } from './StoryPickMark'

interface ReusedFlowBlocksProps {
  meta: Meta
  flow: Flow
  sources: readonly Flow[]
  selectedCardId?: string | null
  selectedUse?: UseRef | null
  cardChangesByKey?: ReadonlyMap<string, CardChange>
  useChangesByKey?: ReadonlyMap<string, UseChange>
  picking?: StoryPicking | null
  resolveImageUrl?: (path: string) => string
  onSelectCard: (flowId: string, cardId: string, usedAt: UseRef) => void
  onOpenFlow: (flowId: string) => void
}

export function ReusedFlowBlocks({ flow, sources, ...props }: ReusedFlowBlocksProps): ReactNode {
  return (flow.uses ?? []).map((use) => {
    const source = sources.find(({ id }) => id === use.flow)
    return source && <ReusedFlowBlock key={use.id} {...props} flow={flow} sources={sources} use={use} source={source} />
  })
}

const NO_CHANGES: ReadonlyMap<string, never> = new Map<string, never>()

function ReusedFlowBlock({
  meta,
  flow,
  use,
  source,
  sources,
  selectedCardId = null,
  selectedUse = null,
  cardChangesByKey = NO_CHANGES,
  useChangesByKey = NO_CHANGES,
  picking = null,
  resolveImageUrl,
  onSelectCard,
  onOpenFlow,
}: ReusedFlowBlocksProps & { use: FlowUse; source: Flow }) {
  const t = useViewerText()
  const change = useChangesByKey.get(cardKey(flow.id, use.id))
  const isSelected = selectedUse?.flowId === flow.id && selectedUse.useId === use.id
  const activate = (cardId: string, isPath: boolean) => {
    if (picking) picking.pick(cardId, isPath ? 'path' : undefined)
    else onSelectCard(source.id, cardId, { flowId: flow.id, useId: use.id })
  }
  const nestedFlows = (source.uses ?? []).flatMap((nested) => {
    const nestedSource = sources.find(({ id }) => id === nested.flow)
    return nestedSource ? [{ nested, nestedSource }] : []
  })
  return (
    <div
      role="group"
      aria-label={t('reusedFlow', { title: source.title })}
      data-reused-flow={use.id}
      className={cn('max-w-full rounded-xl border border-border-strong bg-muted p-3', change?.type === 'removed' && 'border-dashed opacity-90')}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ReusedMark className="text-[11px]" />
        <button
          type="button"
          data-source-flow={source.id}
          aria-label={t('openSourceFlow', { title: source.title })}
          onClick={() => onOpenFlow(source.id)}
          className="inline-flex min-w-0 cursor-pointer items-center gap-0.5 rounded-md text-left text-[14px] font-semibold tracking-tight text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MapText>{source.title}</MapText>
          <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
        {change && <DiffStatusBadge type={change.type} />}
      </div>
      {use.subtitle && (
        <p data-use-subtitle="" className="mt-1 text-[12.5px] text-secondary-foreground keep-words">
          <MapText>{use.subtitle}</MapText>
        </p>
      )}
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {source.cards.map((card) => {
          const cardChange = cardChangesByKey.get(cardKey(source.id, card.id))
          const number = picking?.numberByKey.get(cardKey(source.id, card.id))
          return (
            <li key={card.id}>
              <button
                type="button"
                data-reused-card={card.id}
                aria-current={(isSelected && selectedCardId === card.id) || undefined}
                aria-pressed={picking ? number !== undefined : undefined}
                onClick={(event) => activate(card.id, event.shiftKey)}
                className="relative flex h-full w-[132px] cursor-pointer flex-col gap-1.5 rounded-lg border border-border bg-card p-1.5 text-left outline-none transition-colors hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring aria-[current]:border-(--fm-current)"
              >
                <CardThumbnail isTiny meta={meta} card={card} resolveImageUrl={resolveImageUrl} className="aspect-[16/10] h-auto rounded-md" />
                <span className="line-clamp-2 text-[12px] leading-snug font-medium text-foreground keep-words">
                  <MapText>{card.title}</MapText>
                </span>
                {cardChange && <DiffStatusBadge type={cardChange.type} className="px-1.5 py-0 text-[10px]" />}
                {picking && <StoryPickMark number={number} className="absolute -top-2 -left-2" />}
              </button>
            </li>
          )
        })}
        {nestedFlows.map(({ nested, nestedSource }) => (
          <li key={nested.id}>
            <button
              type="button"
              data-nested-use={nested.id}
              aria-label={t('openSourceFlow', { title: nestedSource.title })}
              onClick={() => onOpenFlow(nestedSource.id)}
              className="flex h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-card px-2 text-[12px] font-medium text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Component aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">
                <MapText>{nestedSource.title}</MapText>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
