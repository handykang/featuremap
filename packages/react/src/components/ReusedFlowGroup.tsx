import type { CardChange, Flow, Meta } from '@featuremap/schema/browser'
import { ArrowUpRight, Component } from 'lucide-react'
import { memo, type CSSProperties, type ReactNode } from 'react'
import { useCoverChoice } from '../lib/cover'
import type { StoryPicking } from '../lib/hooks/use-storyline'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { MapText } from '../lib/map-text'
import { cn } from '../lib/utils'
import type { PositionedUse } from '../model/canvas-layout'
import { hasPhoneCover } from '../model/card-shape'
import type { UseRef } from '../model/deep-link'
import type { Rect } from '../model/minimap'
import type { NestedUse, ReusedCard } from '../model/reused-flow'
import { cardKey } from '../model/versions'
import { GatherMark, LIFTED, LIFTED_ALONE, MovedMark, OTHER_FLOW, type GatherState, type Lift } from './ArrangeMarks'
import { ChangeMark, Screen } from './CanvasCardFace'
import { CURRENT_OUTLINE, NODE_FADE, NODE_RING, type ChangeType, type NodeFade } from './canvas-tones'
import { CardProblemMark } from './CheckMarks'
import { ReusedMark } from './ReusedMark'
import { StoryPickMark } from './StoryPickMark'

interface ReusedFlowGroupProps {
  meta: Meta
  place: PositionedUse
  changeType: ChangeType | undefined
  cardChangesByKey: ReadonlyMap<string, CardChange>
  currentCardId: string | null
  fade: NodeFade
  picking: StoryPicking | null
  resolveImageUrl?: (path: string) => string
  isMoved: boolean
  lift: Lift
  gatherState: GatherState | undefined
  onGather?: (key: string) => void
  onPressUse?: (key: string) => void
  onHoverPlace?: (key: string) => void
  onLeavePlace?: (key: string) => void
  onSelectCard: (flowId: string, cardId: string, usedAt: UseRef) => void
  onOpenFlow: (flowId: string) => void
}

const ROOM_FOR_MARK_LABEL = 400

const rectStyle = ({ x, y, width, height }: Rect): CSSProperties => ({ left: x, top: y, width, height })

export const ReusedFlowGroup = memo(function ReusedFlowGroup({
  meta,
  place,
  changeType,
  cardChangesByKey,
  currentCardId,
  fade,
  picking,
  resolveImageUrl,
  isMoved,
  lift,
  gatherState,
  onGather,
  onPressUse,
  onHoverPlace,
  onLeavePlace,
  onSelectCard,
  onOpenFlow,
}: ReusedFlowGroupProps): ReactNode {
  const t = useViewerText()
  const { source, use, flowId } = place
  const activate = (cardId: string, isShiftHeld: boolean) => {
    if (picking) picking.pick(cardId, isShiftHeld ? 'path' : undefined)
    else if (onGather && (isShiftHeld || gatherState)) onGather(place.key)
    else onSelectCard(source.id, cardId, { flowId, useId: use.id })
  }
  return (
    <div
      role="group"
      aria-label={t('reusedFlow', { title: source.title })}
      data-reused-flow={use.id}
      data-flow={flowId}
      data-item={use.id}
      onPointerEnter={(event) => event.pointerType !== 'touch' && onHoverPlace?.(place.key)}
      onPointerLeave={() => onLeavePlace?.(place.key)}
      onFocus={(event) => event.target.matches(':focus-visible') && onHoverPlace?.(place.key)}
      onBlur={() => onLeavePlace?.(place.key)}
      onClick={(event) => {
        if ((event.target as Element).closest('button')) return
        if (gatherState || event.shiftKey) onGather?.(place.key)
        else onPressUse?.(place.key)
      }}
      data-unlinked={fade === 'unlinked' || undefined}
      className={cn(
        'group/node absolute rounded-xl border bg-muted transition-opacity duration-200 motion-reduce:transition-none',
        gatherState === 'gathered' ? NODE_RING.current : changeType ? NODE_RING[changeType] : 'border-border-strong',
        NODE_FADE[fade],
        gatherState === 'gathered' && CURRENT_OUTLINE,
        gatherState === 'other-flow' && OTHER_FLOW,
        lift !== 'none' && LIFTED,
        lift === 'alone' && LIFTED_ALONE,
      )}
      style={rectStyle(place)}
    >
      <div className="flex h-[54px] items-center gap-2 px-3">
        <ReusedMark isLabelKept={place.width >= ROOM_FOR_MARK_LABEL} className="text-(length:--fm-tag)" />
        <SourceButton source={source} onOpenFlow={onOpenFlow} />
        {changeType && <NamedChangeMark type={changeType} className="ml-auto grid shrink-0" />}
      </div>
      <svg width={place.width} height={place.height} className="pointer-events-none absolute -inset-px overflow-visible">
        {place.lines.map(({ key, path }) => (
          <path
            key={key}
            d={path}
            fill="none"
            markerEnd="url(#fm-arrow-neutral)"
            className="stroke-zinc-500 [stroke-width:calc(var(--fm-edge)*0.6)] group-data-[unlinked]/node:opacity-30 dark:stroke-zinc-400"
          />
        ))}
      </svg>
      <div className="absolute -inset-px">
        {place.cards.map((reused) => (
          <SmallCard
            key={reused.card.id}
            meta={meta}
            reused={reused}
            hasExplicitEntry={use.enter !== undefined}
            changeType={cardChangesByKey.get(cardKey(source.id, reused.card.id))?.type}
            isCurrent={currentCardId === reused.card.id}
            isPicking={picking !== null}
            storyNumber={picking?.numberByKey.get(cardKey(source.id, reused.card.id))}
            resolveImageUrl={resolveImageUrl}
            onActivate={activate}
          />
        ))}
        {place.nested.map((nested) => (
          <NestedPlace key={nested.use.id} nested={nested} onOpenFlow={onOpenFlow} />
        ))}
        {use.subtitle && (
          <p
            data-use-subtitle=""
            title={use.subtitle}
            className="absolute inset-x-3 bottom-0 flex h-[44px] items-center text-(length:--fm-tag) leading-tight text-secondary-foreground group-data-[unlinked]/node:text-muted-foreground"
          >
            <span className="truncate">
              <MapText>{use.subtitle}</MapText>
            </span>
          </p>
        )}
      </div>
      {gatherState && <GatherMark state={gatherState} />}
      {isMoved && !gatherState && <MovedMark />}
    </div>
  )
})

function NamedChangeMark({ type, className }: { type: ChangeType; className: string }) {
  const t = useViewerText()
  return (
    <>
      <ChangeMark type={type} className={className} />
      <span className="sr-only">{t(type)}</span>
    </>
  )
}

function SourceButton({ source, onOpenFlow }: { source: Flow; onOpenFlow: (flowId: string) => void }) {
  const t = useViewerText()
  return (
    <button
      type="button"
      data-canvas-ui="true"
      data-source-flow={source.id}
      aria-label={t('openSourceFlow', { title: source.title })}
      title={t('openSourceFlow', { title: source.title })}
      onClick={() => onOpenFlow(source.id)}
      className="relative z-1 inline-flex min-w-0 cursor-pointer items-center gap-[0.2em] rounded-md text-(length:--fm-reused-title) leading-tight font-bold tracking-tight text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="truncate">
        <MapText>{source.title}</MapText>
      </span>
      <ArrowUpRight aria-hidden className="size-[1em] shrink-0 text-muted-foreground" />
    </button>
  )
}

interface SmallCardProps {
  meta: Meta
  reused: ReusedCard
  hasExplicitEntry: boolean
  changeType: ChangeType | undefined
  isCurrent: boolean
  isPicking: boolean
  storyNumber: number | undefined
  resolveImageUrl?: (path: string) => string
  onActivate: (cardId: string, isPath: boolean) => void
}

function SmallCard({
  meta,
  reused,
  hasExplicitEntry,
  changeType,
  isCurrent,
  isPicking,
  storyNumber,
  resolveImageUrl,
  onActivate,
}: SmallCardProps) {
  const t = useViewerText()
  const { card, isEntry, isExit } = reused
  const isPhone = hasPhoneCover(card, meta, useCoverChoice()) && resolveImageUrl !== undefined
  const doors = [...(isEntry && hasExplicitEntry ? [t('entersHere')] : []), ...(isExit ? [t('leavesHere')] : [])]
  const heading = (
    <span className={cn('flex min-w-0 shrink-0 gap-1', isPhone ? 'flex-1 flex-col items-start' : 'items-center')}>
      {doors.map((door) => (
        <span
          key={door}
          data-door=""
          className="shrink-0 rounded border border-border-strong px-1 text-[10px] leading-[1.4] font-semibold text-secondary-foreground group-data-[small]/world:sr-only"
        >
          {door}
        </span>
      ))}
      <span
        className={cn(
          'min-w-0 text-(length:--fm-reused-card) leading-[1.2] font-semibold tracking-tight text-foreground group-data-[unlinked]/node:text-muted-foreground',
          isPhone ? 'line-clamp-3 keep-words' : 'line-clamp-1 flex-1 break-all',
        )}
      >
        <MapText>{card.title}</MapText>
      </span>
      {changeType && <NamedChangeMark type={changeType} className="grid shrink-0 text-[11px]" />}
      <CardProblemMark cardId={card.id} />
    </span>
  )
  const screen = <Screen isDecorative meta={meta} card={card} resolveImageUrl={resolveImageUrl} className={isPhone ? 'aspect-[195/422] h-full shrink-0' : 'min-h-0 w-full flex-1'} />
  return (
    <button
      type="button"
      data-reused-card={card.id}
      aria-current={isCurrent || undefined}
      aria-pressed={isPicking ? storyNumber !== undefined : undefined}
      onClick={(event) => {
        event.stopPropagation()
        onActivate(card.id, event.shiftKey)
      }}
      className={cn(
        'absolute flex cursor-pointer gap-1.5 rounded-lg border bg-card p-1.5 text-left transition-[border-color,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
        isPhone ? 'items-stretch' : 'flex-col',
        NODE_RING[isCurrent ? 'current' : (changeType ?? 'plain')],
      )}
      style={rectStyle(reused)}
    >
      {isPhone && screen}
      {heading}
      {!isPhone && screen}
      {isPicking && <StoryPickMark number={storyNumber} className="absolute -top-3 -left-3" />}
    </button>
  )
}

function NestedPlace({ nested, onOpenFlow }: { nested: NestedUse; onOpenFlow: (flowId: string) => void }) {
  const t = useViewerText()
  const { source } = nested
  return (
    <button
      type="button"
      data-nested-use={nested.use.id}
      aria-label={t('openSourceFlow', { title: source.title })}
      title={t('openSourceFlow', { title: source.title })}
      onClick={() => onOpenFlow(source.id)}
      className="absolute flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-muted px-2 text-left text-(length:--fm-reused-card) font-semibold text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      style={rectStyle(nested)}
    >
      <Component aria-hidden className="size-[1.1em] shrink-0" />
      <span className="truncate">
        <MapText>{source.title}</MapText>
      </span>
    </button>
  )
}
