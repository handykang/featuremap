import type { ReactNode } from 'react'
import type { Card, Meta } from '@featuremap/schema/browser'
import { ChevronDown, Layers } from 'lucide-react'
import { useViewSettings } from '../lib/view-settings'
import { useIsReader } from '../lib/reader'
import { formatCardCount, type FlowSummary } from '../model/card-navigator'
import { ALL_FLOWS } from '../model/deep-link'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { CardThumbnail } from './CardThumbnail'
import { TinyCover } from './TinyCover'

export interface CanvasLocationProps {
  meta: Meta
  flows: readonly FlowSummary[]
  storyFlows?: readonly FlowSummary[]
  totalCards: number
  currentFlowId: string | null
  currentCard: Card | undefined
  resolveImageUrl?: (path: string) => string
  onSelectFlow: (flowId: string) => void
}

const NO_STORIES: readonly FlowSummary[] = []

export function CanvasLocation({
  meta,
  flows,
  storyFlows = NO_STORIES,
  totalCards,
  currentFlowId,
  currentCard,
  resolveImageUrl,
  onSelectFlow,
}: CanvasLocationProps): ReactNode {
  const t = useViewerText()
  const isReader = useIsReader()
  const currentFlow = [...flows, ...storyFlows].find((flow) => flow.id === currentFlowId)
  const flowTitle = currentFlow?.title ?? t('allFlows')
  const { areCodesShown } = useViewSettings()
  const code = areCodesShown ? currentCard?.code : undefined
  const cardTitle = currentCard && (code ? `${code} ${currentCard.title}` : currentCard.title)

  const flowItems = (group: readonly FlowSummary[]) =>
    group.map((flow) => (
      <DropdownMenuRadioItem key={flow.id} value={flow.id} closeOnSelect textValue={flow.title} className="gap-3 px-2">
        <FlowCover meta={meta} card={flow.cover} resolveImageUrl={resolveImageUrl} />
        <FlowText title={flow.title} detail={flow.detail} />
      </DropdownMenuRadioItem>
    ))

  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <button
          type="button"
          aria-label={[t('location'), meta.name, flowTitle, cardTitle].filter(Boolean).join(' / ')}
          className="glass group pointer-events-auto inline-flex h-9 min-w-0 max-w-full items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {!isReader && (
            <>
              <span className="hidden max-w-[160px] truncate text-muted-foreground @min-[640px]:inline"><MapText>{meta.name}</MapText></span>
              <span aria-hidden className="hidden text-border-strong @min-[640px]:inline">
                /
              </span>
            </>
          )}
          <span className={cardTitle ? 'min-w-0 truncate text-muted-foreground' : 'min-w-0 truncate font-semibold'}>
            <MapText>{flowTitle}</MapText>
          </span>
          {cardTitle && (
            <>
              <span aria-hidden className="text-border-strong">
                /
              </span>
              <span className="min-w-0 truncate font-semibold">
                {code && `${code} `}
                <MapText>{currentCard?.title}</MapText>
              </span>
            </>
          )}
          <ChevronDown
            aria-hidden
            className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" sideOffset={8} className="w-[300px] max-w-[calc(100vw-24px)] bg-popover">
        <DropdownMenuRadioGroup value={currentFlow?.id ?? ALL_FLOWS} onValueChange={onSelectFlow}>
          <DropdownMenuRadioItem value={ALL_FLOWS} closeOnSelect textValue={t('allFlows')} className="gap-3 px-2">
            <span className="grid h-10 w-15 shrink-0 place-items-center rounded-md bg-muted">
              <Layers className="size-4" />
            </span>
            <FlowText title={t('allFlows')} detail={formatCardCount(totalCards, t)} />
          </DropdownMenuRadioItem>
          {flowItems(flows)}
          {storyFlows.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="px-2">{t('storyline')}</DropdownMenuLabel>
              {flowItems(storyFlows)}
            </>
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function FlowText({ title, detail }: { title: string; detail: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-[13px] font-semibold tracking-tight"><MapText>{title}</MapText></span>
      <span className="truncate text-[11.5px] text-muted-foreground tabular-nums">{detail}</span>
    </span>
  )
}

function FlowCover({
  meta,
  card,
  resolveImageUrl,
}: {
  meta: Meta
  card: Card | undefined
  resolveImageUrl?: (path: string) => string
}) {
  const isReader = useIsReader()
  if (isReader && card) {
    return <CardThumbnail isTiny meta={meta} card={card} resolveImageUrl={resolveImageUrl} className="h-10 w-15 shrink-0 rounded-md" />
  }
  return (
    <TinyCover
      meta={meta}
      card={card}
      resolveImageUrl={resolveImageUrl}
      className="h-10 w-15 shrink-0 rounded-md border border-border"
    />
  )
}
