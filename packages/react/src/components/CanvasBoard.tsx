import type { CardChange, Flow, Meta, UseChange } from '@featuremap/schema/browser'
import { Fragment, memo, useMemo, type CSSProperties, type ReactNode } from 'react'
import type { StoryPicking } from '../lib/hooks/use-storyline'
import type { CanvasLayout, PositionedCard, PositionedEdge } from '../model/canvas-layout'
import { LABEL_LINE_HEIGHT } from '../model/label-text'
import { findLinkedPath, findStartCards, type LinkedPath } from '../model/linked-path'
import type { UseRef } from '../model/deep-link'
import { isUnmappedLink, stopOf, type StoryFlow } from '../model/story-flow'
import { cardKey } from '../model/versions'
import { isImageShrunk } from '../model/view-settings'
import { Card as BeuiCard } from '../ui/card'
import { JoinedMapTexts, useLangOf } from '../lib/map-text'
import { useViewSettings } from '../lib/view-settings'
import { cn } from '../lib/utils'
import { GatherMark, LIFTED, LIFTED_ALONE, MovedMark, OTHER_FLOW, type GatherState, type Lift } from './ArrangeMarks'
import { CanvasCardFace } from './CanvasCardFace'
import { CURRENT_OUTLINE, DIMMED, NODE_FADE, NODE_RING, type ChangeType, type NodeFade } from './canvas-tones'
import { FlowImageMenu, type FlowImageMenuProps } from './FlowImageMenu'
import { ReusedFlowGroup } from './ReusedFlowGroup'
import { UsedIn } from './UsedIn'
import { StoryDetailsButton, StoryPickMark } from './StoryPickMark'

type EdgeTone = ChangeType | 'neutral' | 'linked'

const EDGE_STROKE: Record<EdgeTone, string> = {
  added: 'stroke-emerald-500',
  changed: 'stroke-amber-500',
  removed: 'stroke-rose-500',
  neutral: 'stroke-zinc-500 dark:stroke-zinc-400',
  linked: 'stroke-(--fm-current)',
}

const EDGE_ARROW: Record<EdgeTone, string> = {
  neutral: 'fill-zinc-500 dark:fill-zinc-400',
  added: 'fill-[#10b981]',
  changed: 'fill-[#f59e0b]',
  removed: 'fill-[#f43f5e]',
  linked: 'fill-(--fm-current)',
}

const EDGE_LABEL: Record<EdgeTone, string> = {
  added:
    'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-950/90 dark:text-emerald-300',
  changed:
    'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-400/45 dark:bg-amber-950/90 dark:text-amber-300',
  removed:
    'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/45 dark:bg-rose-950/90 dark:text-rose-300',
  neutral: 'border-zinc-400 bg-card text-foreground dark:border-zinc-500 dark:bg-[#141720]',
  linked: 'border-(--fm-current) bg-card text-(--fm-current) dark:bg-[#141720]',
}

const FADED_EDGE_LABEL = 'border-border bg-card text-muted-foreground dark:bg-[#141720]'

const SPOTLIGHT_FADE = 'transition-opacity duration-200 motion-reduce:transition-none'

const ROOM_FOR_ANY_SIZE = 100

const LANE_CHIP_PLACE = 'pointer-events-auto mt-[0.3em] text-(length:--fm-lane) group-data-[small]/world:mt-0.5 group-data-[small]/world:py-0'

const REPLAY_BACKDROP = 'opacity-[calc(1-0.5*var(--fm-replay-others,1))]'

export interface BoardReplay {
  stops: ReadonlySet<string>
  trail: ReactNode
}

export interface BoardArranging {
  grips: ReadonlyMap<string, ReactNode>
  liftedKeys: ReadonlySet<string>
  gathered: { flowId: string | null; keys: ReadonlySet<string> } | null
  onGather: (key: string) => void
  onPressUse: (key: string) => void
}

export interface BoardFlowImages {
  busyFlowId: string | null
  onPick: FlowImageMenuProps['onPick']
}

export interface CanvasBoardProps {
  meta: Meta
  layout: CanvasLayout
  storyFlow: StoryFlow | null
  cardChangesByKey: ReadonlyMap<string, CardChange>
  useChangesByKey: ReadonlyMap<string, UseChange>
  hostFlows: readonly Flow[]
  currentKey: string | null
  currentReusedCardId: string | null
  isSpotlit: boolean
  describedKey: string | null
  popoverId: string
  picking: StoryPicking | null
  replay?: BoardReplay | null
  movedKeys?: ReadonlySet<string>
  arranging?: BoardArranging | null
  flowImages?: BoardFlowImages | null
  resolveImageUrl?: (path: string) => string
  onHoverCard: (key: string) => void
  onLeaveCard: (key: string) => void
  onSelectCard: (flowId: string, cardId: string, usedAt?: UseRef) => void
  onOpenFlow: (flowId: string) => void
  onOpenUse: (place: UseRef) => void
}

const NO_KEYS: ReadonlySet<string> = new Set()

export const CanvasBoard = memo(function CanvasBoard({
  meta,
  layout,
  storyFlow,
  cardChangesByKey,
  useChangesByKey,
  hostFlows,
  currentKey,
  currentReusedCardId,
  isSpotlit,
  describedKey,
  popoverId,
  picking,
  replay = null,
  movedKeys = NO_KEYS,
  arranging = null,
  flowImages = null,
  resolveImageUrl,
  onHoverCard,
  onLeaveCard,
  onSelectCard,
  onOpenFlow,
  onOpenUse,
}: CanvasBoardProps) {
  const isShrunk = isImageShrunk(useViewSettings())
  const starts = useMemo(() => findStartCards(layout), [layout])
  const linkedKey = !replay && !picking ? currentKey : null
  const path = useMemo(() => (linkedKey ? findLinkedPath(layout, linkedKey) : null), [layout, linkedKey])
  const fadeOf = (key: string): NodeFade => {
    if (replay) return key === currentKey ? 'none' : replay.stops.has(key) ? 'replay-stop' : 'replay-other'
    if (isSpotlit && currentKey !== key) return 'spotlight'
    return path && !path.cards.has(key) ? 'unlinked' : 'none'
  }
  const gatherStateOf = (key: string, flowId: string): GatherState | undefined => {
    const gathered = arranging?.gathered
    if (!gathered) return undefined
    if (gathered.flowId !== null && gathered.flowId !== flowId) return 'other-flow'
    return gathered.keys.has(key) ? 'gathered' : 'open'
  }
  const liftOf = (key: string): Lift => {
    if (!arranging?.liftedKeys.has(key)) return 'none'
    return arranging.liftedKeys.size === 1 ? 'alone' : 'together'
  }
  const isOnRoute = ({ flowId, from, to }: PositionedEdge) =>
    replay !== null && [from, to].every((cardId) => replay.stops.has(cardKey(flowId, cardId)))
  return (
    <>
      <div data-lines="" className={cn('fm-lines', replay ? REPLAY_BACKDROP : cn(SPOTLIGHT_FADE, isSpotlit && DIMMED))}>
        {layout.lanes.map((lane) => (
          <div
            key={lane.flowId}
            className="pointer-events-none absolute rounded-2xl border border-border bg-[#fcfcfd] dark:bg-[#0f1117]"
            style={{ left: lane.x, top: lane.y, width: lane.width, height: lane.height }}
          >
            <div className="flex items-start gap-2">
              <div
                data-flow-name=""
                className="min-w-0 truncate rounded-br-lg rounded-tl-2xl border-r border-b border-border bg-card px-3 py-1 text-(length:--fm-lane) leading-tight font-bold text-secondary-foreground dark:bg-[#141720]"
              >
                <JoinedMapTexts texts={[lane.group, lane.title].filter((text) => text !== undefined)} separator=" · " />
              </div>
              <UsedIn
                hostFlows={hostFlows}
                sourceFlowId={lane.flowId}
                className={cn(LANE_CHIP_PLACE, 'min-w-0')}
                isShrunk={isShrunk}
                onOpenUse={onOpenUse}
              />
              {flowImages && (
                <FlowImageMenu
                  flowId={lane.flowId}
                  flowTitle={lane.title}
                  isBusy={flowImages.busyFlowId === lane.flowId}
                  className={LANE_CHIP_PLACE}
                  onPick={flowImages.onPick}
                />
              )}
            </div>
          </div>
        ))}
        <CanvasEdges layout={layout} storyFlow={storyFlow} path={path} />
        <CanvasEdgeLabels edges={layout.edges.filter((edge) => !isOnRoute(edge))} path={path} />
      </div>
      {replay?.trail}
      <div data-lines="">
        <CanvasEdgeLabels edges={layout.edges.filter(isOnRoute)} path={null} />
      </div>
      {layout.uses.map((place) => (
        <Fragment key={place.key}>
          <ReusedFlowGroup
            meta={meta}
            place={place}
            changeType={useChangesByKey.get(place.key)?.type}
            cardChangesByKey={cardChangesByKey}
            currentCardId={currentKey === place.key ? currentReusedCardId : null}
            fade={fadeOf(place.key)}
            picking={picking}
            resolveImageUrl={resolveImageUrl}
            isMoved={movedKeys.has(place.key)}
            lift={liftOf(place.key)}
            gatherState={gatherStateOf(place.key, place.flowId)}
            onGather={arranging?.onGather}
            onPressUse={arranging?.onPressUse}
            onHoverPlace={arranging ? onHoverCard : undefined}
            onLeavePlace={arranging ? onLeaveCard : undefined}
            onSelectCard={onSelectCard}
            onOpenFlow={onOpenFlow}
          />
          {arranging?.grips.get(place.key)}
        </Fragment>
      ))}
      {layout.nodes.map((node) => {
        const key = cardKey(node.flowId, node.card.id)
        return (
          <Fragment key={key}>
            <CanvasNode
              nodeKey={key}
              meta={meta}
              node={node}
              step={stopOf(storyFlow, node.card.id)?.step}
              changeType={cardChangesByKey.get(key)?.type}
              isCurrent={currentKey === key}
              isStart={starts.has(key)}
              fade={fadeOf(key)}
              picking={picking}
              describedBy={describedKey === key ? popoverId : undefined}
              resolveImageUrl={resolveImageUrl}
              onHoverCard={onHoverCard}
              onLeaveCard={onLeaveCard}
              onSelectCard={onSelectCard}
              isMoved={movedKeys.has(key)}
              lift={liftOf(key)}
              gatherState={gatherStateOf(key, node.flowId)}
              onGather={arranging?.onGather}
            />
            {arranging?.grips.get(key)}
          </Fragment>
        )
      })}
    </>
  )
})

function edgeDash({ key, diffType }: PositionedEdge, storyFlow: StoryFlow | null): string | undefined {
  if (diffType === 'removed') return '5 4'
  return isUnmappedLink(storyFlow, key) ? '6 6' : undefined
}

function CanvasEdges({ layout, storyFlow, path }: { layout: CanvasLayout; storyFlow: StoryFlow | null; path: LinkedPath | null }) {
  const ordered = path ? [...layout.edges].sort((a, b) => Number(path.edges.has(a)) - Number(path.edges.has(b))) : layout.edges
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
      {ordered.map((edge) => {
        const isLinked = path?.edges.has(edge) ?? false
        const tone = edge.diffType ?? (isLinked ? 'linked' : 'neutral')
        return (
          <path
            key={edge.key}
            d={edge.path}
            fill="none"
            strokeDasharray={edgeDash(edge, storyFlow)}
            markerEnd={`url(#fm-arrow-${tone})`}
            data-linked={isLinked || undefined}
            className={cn(
              EDGE_STROKE[tone],
              isLinked ? '[stroke-width:var(--fm-edge-on)]' : '[stroke-width:var(--fm-edge)]',
              path && !isLinked && 'opacity-20',
            )}
          />
        )
      })}
    </svg>
  )
}

function CanvasEdgeLabels({ edges, path }: { edges: readonly PositionedEdge[]; path: LinkedPath | null }) {
  const { areLineNamesShown } = useViewSettings()
  if (!areLineNamesShown) return null
  return edges.map((edge) => {
    const isLinked = path?.edges.has(edge) ?? false
    if (!edge.label) return null
    return <CanvasEdgeLabel key={edge.key} edge={edge} isLinked={isLinked} isFaded={path !== null && !isLinked} />
  })
}

function nameStyle({ labelX, labelY, labelRoom }: PositionedEdge): CSSProperties {
  const room = Math.min(Math.max(labelRoom, 1), ROOM_FOR_ANY_SIZE).toFixed(3)
  return { left: labelX, top: labelY, lineHeight: `${LABEL_LINE_HEIGHT}px`, ['--fm-label-room' as string]: room }
}

function CanvasEdgeLabel({ edge, isLinked, isFaded }: { edge: PositionedEdge; isLinked: boolean; isFaded: boolean }) {
  const tone = edge.diffType ?? (isLinked ? 'linked' : 'neutral')
  const langOf = useLangOf()
  return (
    <div
      data-edge-label=""
      lang={langOf(edge.label)}
      data-side={edge.labelSide}
      className={cn(
        'fm-line-name pointer-events-none absolute z-10 rounded-md border px-1 py-[0.5px] text-center text-[12px] font-semibold whitespace-nowrap shadow-xs',
        isFaded ? FADED_EDGE_LABEL : EDGE_LABEL[tone],
      )}
      style={nameStyle(edge)}
    >
      {(edge.labelLines ?? [edge.label]).map((line, index) => (
        <div key={index}>{line}</div>
      ))}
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
  isStart: boolean
  fade: NodeFade
  picking: StoryPicking | null
  describedBy: string | undefined
  resolveImageUrl: CanvasBoardProps['resolveImageUrl']
  onHoverCard: CanvasBoardProps['onHoverCard']
  onLeaveCard: CanvasBoardProps['onLeaveCard']
  onSelectCard: CanvasBoardProps['onSelectCard']
  isMoved: boolean
  lift: Lift
  gatherState: GatherState | undefined
  onGather: BoardArranging['onGather'] | undefined
}

const CanvasNode = memo(function CanvasNode({
  nodeKey,
  meta,
  node,
  step,
  changeType,
  isCurrent,
  isStart,
  fade,
  picking,
  describedBy,
  resolveImageUrl,
  onHoverCard,
  onLeaveCard,
  onSelectCard,
  isMoved,
  lift,
  gatherState,
  onGather,
}: CanvasNodeProps) {
  const storyNumber = picking?.numberByKey.get(nodeKey)
  const isMarked = isCurrent || gatherState === 'gathered'
  const activate = (isShiftHeld: boolean) => {
    if (picking) picking.pick(node.card.id, isShiftHeld ? 'path' : undefined)
    else if (onGather && (isShiftHeld || gatherState)) onGather(nodeKey)
    else onSelectCard(node.flowId, node.card.id)
  }

  return (
    <>
      <BeuiCard
        data-canvas-node="true"
        data-flow={node.flowId}
        data-item={node.card.id}
        data-unlinked={fade === 'unlinked' || undefined}
        size="compact"
        role="button"
        tabIndex={0}
        aria-current={isCurrent || undefined}
        aria-pressed={picking ? storyNumber !== undefined : gatherState && gatherState === 'gathered'}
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
          'group/node absolute flex cursor-pointer flex-col rounded-xl border bg-card p-2 text-left transition-[border-color,box-shadow,opacity] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
          NODE_FADE[fade],
          NODE_RING[isMarked ? 'current' : (changeType ?? 'plain')],
          isMarked && CURRENT_OUTLINE,
          gatherState === 'other-flow' && OTHER_FLOW,
          lift !== 'none' && LIFTED,
          lift === 'alone' && LIFTED_ALONE,
          isStart && !isMarked && !changeType && fade !== 'unlinked' && 'border-foreground/70 ring-1 ring-foreground/70 hover:border-foreground',
        )}
        style={{ left: node.x, top: node.y, width: node.width, height: node.height }}
      >
        <CanvasCardFace
          meta={meta}
          card={node.card}
          step={step}
          changeType={changeType}
          isStart={isStart}
          isCurrent={isCurrent}
          resolveImageUrl={resolveImageUrl}
        />
        {gatherState && <GatherMark state={gatherState} />}
        {isMoved && !gatherState && <MovedMark />}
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
