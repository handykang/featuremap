import type { CardChange, Meta } from '@featuremap/schema/browser'
import { memo, type ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import type { StoryPicking } from '../lib/hooks/use-storyline'
import type { CanvasLayout, PositionedCard, PositionedEdge } from '../model/canvas-layout'
import { mainColumn, pickCover } from '../model/cover'
import { isUnmappedLink, stopOf, type StoryFlow } from '../model/story-flow'
import { cardKey } from '../model/versions'
import { Card as BeuiCard } from '../ui/card'
import { useCoverChoice } from '../lib/cover'
import { useIsReader } from '../lib/reader'
import { cn } from '../lib/utils'
import { AudienceBadge, DiffStatusBadge, LifecycleBadge } from './badges'
import { CardCheckCounts } from './CheckMarks'
import { CardThumbnail } from './CardThumbnail'
import { StepNumber } from './StepNumber'
import { StoryDetailsButton, StoryPickMark } from './StoryPickMark'

type ChangeType = CardChange['type']
type EdgeTone = ChangeType | 'neutral'

const EDGE_STROKE: Record<EdgeTone, string> = {
  added: 'stroke-emerald-500',
  changed: 'stroke-amber-500',
  removed: 'stroke-rose-500',
  neutral: 'stroke-zinc-400 dark:stroke-zinc-500/80',
}

const EDGE_ARROW: Record<EdgeTone, string> = {
  neutral: 'fill-zinc-400 dark:fill-zinc-500',
  added: 'fill-[#10b981]',
  changed: 'fill-[#f59e0b]',
  removed: 'fill-[#f43f5e]',
}

const EDGE_LABEL: Record<EdgeTone, string> = {
  added:
    'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-950/90 dark:text-emerald-300',
  changed:
    'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/45 dark:bg-amber-950/90 dark:text-amber-300',
  removed:
    'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/45 dark:bg-rose-950/90 dark:text-rose-300',
  neutral: 'border-border-strong bg-card text-secondary-foreground dark:bg-[#141720]',
}

const NODE_RING: Record<ChangeType | 'current' | 'plain', string> = {
  current:
    'border-(--fm-current) ring-2 ring-(--fm-current)/35 shadow-[0_0_28px_color-mix(in_srgb,var(--fm-glow)_22%,transparent)] dark:ring-(--fm-current)/45 dark:shadow-[0_0_34px_color-mix(in_srgb,var(--fm-glow)_30%,transparent)]',
  added:
    'border-emerald-400/80 ring-2 ring-emerald-500/18 shadow-[0_0_26px_rgba(16,185,129,0.16)] dark:border-emerald-400/70 dark:ring-emerald-400/25 dark:shadow-[0_0_30px_rgba(16,185,129,0.22)]',
  changed:
    'border-amber-400/85 ring-2 ring-amber-500/18 shadow-[0_0_26px_rgba(245,158,11,0.18)] dark:border-amber-400/75 dark:ring-amber-400/28 dark:shadow-[0_0_32px_rgba(245,158,11,0.24)]',
  removed: 'border-dashed border-rose-400/80 ring-2 ring-rose-500/15 dark:border-rose-400/70 dark:ring-rose-400/20',
  plain: 'border-border shadow-sm hover:border-border-strong',
}

const SPOTLIGHT_FADE = 'transition-opacity duration-200 motion-reduce:transition-none'
const DIMMED = 'opacity-15'

type NodeFade = 'none' | 'spotlight' | 'replay-stop' | 'replay-other'

const NODE_FADE: Record<NodeFade, string | null> = {
  none: null,
  spotlight: DIMMED,
  'replay-stop': 'transition-none opacity-[calc(1-0.4*var(--fm-replay-stops,1))]',
  'replay-other': 'transition-none opacity-[calc(1-0.8*var(--fm-replay-others,1))]',
}
const REPLAY_BACKDROP = 'opacity-[calc(1-0.5*var(--fm-replay-others,1))]'

export interface BoardReplay {
  stops: ReadonlySet<string>
  trail: ReactNode
}

export interface CanvasBoardProps {
  meta: Meta
  layout: CanvasLayout
  storyFlow: StoryFlow | null
  cardChangesByKey: ReadonlyMap<string, CardChange>
  currentKey: string | null
  isSpotlit: boolean
  describedKey: string | null
  popoverId: string
  picking: StoryPicking | null
  replay?: BoardReplay | null
  resolveImageUrl?: (path: string) => string
  onHoverCard: (key: string) => void
  onLeaveCard: (key: string) => void
  onSelectCard: (flowId: string, cardId: string) => void
}

export const CanvasBoard = memo(function CanvasBoard({
  meta,
  layout,
  storyFlow,
  cardChangesByKey,
  currentKey,
  isSpotlit,
  describedKey,
  popoverId,
  picking,
  replay = null,
  resolveImageUrl,
  onHoverCard,
  onLeaveCard,
  onSelectCard,
}: CanvasBoardProps) {
  const isReader = useIsReader()
  const fadeOf = (key: string): NodeFade => {
    if (replay) return key === currentKey ? 'none' : replay.stops.has(key) ? 'replay-stop' : 'replay-other'
    return isSpotlit && currentKey !== key ? 'spotlight' : 'none'
  }
  const isOnRoute = ({ flowId, from, to }: PositionedEdge) =>
    replay !== null && [from, to].every((cardId) => replay.stops.has(cardKey(flowId, cardId)))
  return (
    <>
      <div className={replay ? REPLAY_BACKDROP : cn(SPOTLIGHT_FADE, isSpotlit && DIMMED)}>
        {layout.lanes.map((lane) => (
          <div
            key={lane.flowId}
            className="pointer-events-none absolute rounded-2xl border border-border bg-[#fcfcfd] dark:bg-[#0f1117]"
            style={{ left: lane.x, top: lane.y, width: lane.width, height: lane.height }}
          >
            <div
              className={cn(
                'inline-flex items-center gap-1.5 rounded-br-lg rounded-tl-2xl border-r border-b border-border bg-card px-3 py-1 text-[10.5px] font-bold tracking-[0.06em] text-muted-foreground dark:bg-[#141720]',
                !isReader && 'uppercase',
              )}
            >
              {lane.group ? `${lane.group} · ${lane.title}` : lane.title}
            </div>
          </div>
        ))}
        <CanvasEdges layout={layout} storyFlow={storyFlow} />
        <CanvasEdgeLabels edges={layout.edges.filter((edge) => !isOnRoute(edge))} />
      </div>
      {replay?.trail}
      <CanvasEdgeLabels edges={layout.edges.filter(isOnRoute)} />
      {layout.nodes.map((node) => {
        const key = cardKey(node.flowId, node.card.id)
        return (
          <CanvasNode
            key={key}
            nodeKey={key}
            meta={meta}
            node={node}
            step={stopOf(storyFlow, node.card.id)?.step}
            changeType={cardChangesByKey.get(key)?.type}
            isCurrent={currentKey === key}
            fade={fadeOf(key)}
            picking={picking}
            describedBy={describedKey === key ? popoverId : undefined}
            resolveImageUrl={resolveImageUrl}
            onHoverCard={onHoverCard}
            onLeaveCard={onLeaveCard}
            onSelectCard={onSelectCard}
          />
        )
      })}
    </>
  )
})

function edgeDash({ key, diffType }: PositionedEdge, storyFlow: StoryFlow | null): string | undefined {
  if (diffType === 'removed') return '5 4'
  return isUnmappedLink(storyFlow, key) ? '6 6' : undefined
}

function CanvasEdges({ layout, storyFlow }: { layout: CanvasLayout; storyFlow: StoryFlow | null }) {
  return (
    <svg
      width={layout.width}
      height={layout.height}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className="pointer-events-none absolute inset-0 overflow-visible"
    >
      <defs>
        {(Object.keys(EDGE_ARROW) as EdgeTone[]).map((tone) => (
          <marker
            key={tone}
            id={`fm-arrow-${tone}`}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" className={EDGE_ARROW[tone]} />
          </marker>
        ))}
      </defs>
      {layout.edges.map((edge) => {
        const tone = edge.diffType ?? 'neutral'
        return (
          <path
            key={edge.key}
            d={edge.path}
            fill="none"
            strokeWidth={edge.diffType ? 2.2 : 1.75}
            strokeDasharray={edgeDash(edge, storyFlow)}
            markerEnd={`url(#fm-arrow-${tone})`}
            className={EDGE_STROKE[tone]}
          />
        )
      })}
    </svg>
  )
}

function CanvasEdgeLabels({ edges }: { edges: readonly PositionedEdge[] }) {
  return edges.map((edge) => (edge.label ? <CanvasEdgeLabel key={edge.key} edge={edge} /> : null))
}

function CanvasEdgeLabel({ edge }: { edge: PositionedEdge }) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold shadow-xs',
        EDGE_LABEL[edge.diffType ?? 'neutral'],
      )}
      style={{ left: edge.labelX, top: edge.labelY }}
    >
      {edge.diffType === 'added' ? `+ ${edge.label}` : edge.label}
    </div>
  )
}

interface CanvasNodeProps {
  nodeKey: string
  meta: Meta
  node: PositionedCard
  step: number | undefined
  changeType: ChangeType | undefined
  isCurrent: boolean
  fade: NodeFade
  picking: StoryPicking | null
  describedBy: string | undefined
  resolveImageUrl: CanvasBoardProps['resolveImageUrl']
  onHoverCard: CanvasBoardProps['onHoverCard']
  onLeaveCard: CanvasBoardProps['onLeaveCard']
  onSelectCard: CanvasBoardProps['onSelectCard']
}

const CanvasNode = memo(function CanvasNode({
  nodeKey,
  meta,
  node,
  step,
  changeType,
  isCurrent,
  fade,
  picking,
  describedBy,
  resolveImageUrl,
  onHoverCard,
  onLeaveCard,
  onSelectCard,
}: CanvasNodeProps) {
  const coverChoice = useCoverChoice()
  const cover = pickCover(node.card, meta, coverChoice)
  const isReader = useIsReader()
  const t = useViewerText()
  const primaryRoute = node.card.agent?.routes?.[0] ?? cover.view?.path ?? node.card.views?.[mainColumn(meta)?.key ?? '']?.path ?? t('missingValue')

  const storyNumber = picking?.numberByKey.get(nodeKey)
  const activate = (isPath: boolean) => {
    if (picking) picking.pick(node.card.id, isPath ? 'path' : undefined)
    else onSelectCard(node.flowId, node.card.id)
  }

  return (
    <>
      <BeuiCard
        data-canvas-node="true"
        size="compact"
        role="button"
        tabIndex={0}
        aria-current={isCurrent || undefined}
        aria-pressed={picking ? storyNumber !== undefined : undefined}
        aria-describedby={describedBy}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'touch') onHoverCard(nodeKey)
        }}
        onPointerLeave={() => onLeaveCard(nodeKey)}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) onHoverCard(nodeKey)
        }}
        onBlur={() => onLeaveCard(nodeKey)}
        onClick={(event) => {
          event.stopPropagation()
          activate(event.shiftKey)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            activate(event.shiftKey)
          }
        }}
        className={cn(
          'absolute flex cursor-pointer flex-col justify-between gap-2 rounded-xl border bg-card p-2.5 text-left transition-[border-color,box-shadow,opacity] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
          NODE_FADE[fade],
          NODE_RING[isCurrent ? 'current' : (changeType ?? 'plain')],
        )}
        style={{ left: node.x, top: node.y, width: node.width, height: node.height }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <StepNumber step={step} />
            {node.card.code && (
              <span className="inline-flex shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-foreground">
                {node.card.code}
              </span>
            )}
            <span className="truncate text-[13px] font-semibold tracking-tight text-foreground">{node.card.title}</span>
          </div>
          {changeType ? (
            <DiffStatusBadge type={changeType} className="px-1.5 py-0 text-[10px]" />
          ) : (
            <LifecycleBadge lifecycle={node.card.lifecycle} />
          )}
        </div>

        <CardThumbnail meta={meta} card={node.card} resolveImageUrl={resolveImageUrl} className={isReader ? 'min-h-0 flex-1' : 'h-[82px]'} />

        <CardCheckCounts cardId={node.card.id} />

        {!isReader && (
          <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-1.5">
            <div className="flex min-w-0 items-center gap-1 overflow-hidden">
              {(node.card.conditions?.who ?? []).slice(0, 2).map((key) => (
                <AudienceBadge key={key} meta={meta} audienceKey={key} />
              ))}
            </div>
            <span className="truncate font-mono text-[10px] text-muted-foreground">{primaryRoute}</span>
          </div>
        )}
        {picking && (
          <StoryPickMark number={storyNumber} className="absolute -top-5 -left-5 size-9 text-[16px]" />
        )}
      </BeuiCard>
      {picking && (
        <StoryDetailsButton
          title={node.card.title}
          style={{ left: node.x + node.width - 18, top: node.y - 16 }}
          className={cn('absolute size-9', NODE_FADE[fade])}
          onClick={() => onSelectCard(node.flowId, node.card.id)}
        />
      )}
    </>
  )
})
