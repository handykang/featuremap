import type { Card, CardChange, Flow, Meta, UseChange } from '@featuremap/schema/browser'
import { AlertCircle, Clock } from 'lucide-react'
import { formatConditionValue } from '../model/conditions'
import { cardMatchesAudience } from '../model/filter'
import { evaluateFreshness, latestCheckedDate } from '../model/freshness'
import { useReducedMotion } from '../lib/hooks/use-reduced-motion'
import { useEffect, useRef, type ReactNode } from 'react'
import type { StoryPicking } from '../lib/hooks/use-storyline'
import type { UseRef } from '../model/deep-link'
import { stopOf, type StoryFlow } from '../model/story-flow'
import { formatFlowSize } from '../model/card-navigator'
import { cardKey } from '../model/versions'
import { Card as BeuiCard } from '../ui/card'
import { Tooltip } from '../ui/tooltip'
import { useAreChecksShown } from '../lib/checks'
import { ConditionText, JoinedMapTexts, MapText } from '../lib/map-text'
import { useViewSettings } from '../lib/view-settings'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { AudienceBadge, DiffStatusBadge, LifecycleBadge } from './badges'
import type { CardRequest } from './CanvasView'
import { CardCheckCounts } from './CheckMarks'
import { ScreenSurfaceGrid } from './ScreenSurfacePreview'
import { ReusedFlowBlocks } from './ReusedFlowBlock'
import { StepNumber } from './StepNumber'
import { StoryDetailsButton, StoryPickMark } from './StoryPickMark'
import { UsedIn } from './UsedIn'

export interface ListViewProps {
  meta: Meta
  flows: Flow[]
  storyFlow?: StoryFlow | null
  selectedAudience: string | null
  selectedCardId: string | null
  selectedUse?: UseRef | null
  isDiffEnabled: boolean
  targetVersion: string
  baseVersion: string | null
  cardChangesByKey: ReadonlyMap<string, CardChange>
  removedCardsByFlow: ReadonlyMap<string, Card[]>
  useChangesByKey?: ReadonlyMap<string, UseChange>
  hostFlows?: readonly Flow[]
  useSources?: readonly Flow[]
  resolveImageUrl?: (path: string) => string
  now: Date
  picking?: StoryPicking | null
  cardRequest?: CardRequest | null
  onSelectCard: (flowId: string, cardId: string, usedAt?: UseRef) => void
  onOpenFlow?: (flowId: string) => void
}

const doNothing = () => undefined
const NO_CHANGES: ReadonlyMap<string, never> = new Map<string, never>()

export function ListView({
  meta,
  flows,
  storyFlow = null,
  selectedAudience,
  selectedCardId,
  selectedUse = null,
  isDiffEnabled,
  targetVersion,
  baseVersion,
  cardChangesByKey,
  removedCardsByFlow,
  useChangesByKey = NO_CHANGES,
  hostFlows = flows,
  useSources = hostFlows,
  resolveImageUrl,
  now,
  picking = null,
  cardRequest = null,
  onSelectCard,
  onOpenFlow = doNothing,
}: ListViewProps) {
  const t = useViewerText()
  const summaryText = (value: unknown) => formatConditionValue(value, meta) ?? t('missingValue')
  const areChecksShown = useAreChecksShown()
  const { areCodesShown, areWhoAndRouteShown } = useViewSettings()
  const listRef = useRef<HTMLElement>(null)
  const shouldReduceMotion = useReducedMotion()
  const activate = (flowId: string, cardId: string, isPath: boolean) => {
    if (picking) picking.pick(cardId, isPath ? 'path' : undefined)
    else onSelectCard(flowId, cardId)
  }

  useEffect(() => {
    if (!cardRequest) return
    listRef.current
      ?.querySelector(`[data-card-id="${CSS.escape(cardRequest.cardId)}"]`)
      ?.scrollIntoView({ block: 'center', behavior: shouldReduceMotion ? 'auto' : 'smooth' })
  }, [cardRequest, shouldReduceMotion])

  const surfaceSummary = meta.columns.map((column) => column.label).join(' · ')

  if (flows.length === 0) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <AlertCircle className="size-6 text-muted-foreground" />
        <p className="text-sm font-semibold text-foreground">{t('noMatchingScreens')}</p>
        <p className="text-xs text-muted-foreground">
          {t(areChecksShown ? 'clearFiltersWithChecks' : 'clearFilters')}
        </p>
      </main>
    )
  }

  return (
    <main
      ref={listRef}
      className={cn('flex-1 overflow-y-auto px-6 pt-5 pb-20', picking && 'pb-44')}
    >
      <div className="mx-auto flex max-w-[1040px] flex-col gap-7">
        {flows.map((flow) => {
          const removedCards = isDiffEnabled
            ? (removedCardsByFlow.get(flow.id) ?? []).filter((card) =>
                cardMatchesAudience(card, selectedAudience),
              )
            : []
          const totalCount = flow.cards.length + removedCards.length

          return (
            <section key={flow.id} className="flex flex-col gap-3.5">
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border pb-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    {flow.group && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                        <MapText>{flow.group}</MapText>
                      </span>
                    )}
                    <h2 className="text-lg font-bold tracking-tight text-foreground">
                      <MapText>{flow.title}</MapText>
                    </h2>
                    <UsedIn hostFlows={hostFlows} sourceFlowId={flow.id} className="text-[11.5px]" onOpenUse={({ flowId }) => onOpenFlow(flowId)} />
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                    {flow.subtitle && <JoinedMapTexts texts={[flow.subtitle, '']} separator=" · " />}
                    <span className="tabular-nums">{storyFlow ? formatFlowSize(flow, t) : t('screenCount', { count: totalCount })}</span>
                    {isDiffEnabled && baseVersion
                      ? ` · ${t('comparing', { target: targetVersion, base: baseVersion })}`
                      : ` · v${targetVersion}`}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                  <span className="rounded-md border border-border bg-card px-2 py-1 font-medium text-secondary-foreground">
                    {t('surfaceCount', { count: meta.columns.length, names: surfaceSummary })}
                  </span>
                  <span className="rounded-md border border-border bg-card px-2 py-1 font-medium tabular-nums text-secondary-foreground">
                    {t('staleAfter', { days: meta.staleAfterDays })}
                  </span>
                </div>
              </div>

              {flow.cards.length === 0 && removedCards.length === 0 && (flow.uses ?? []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-border-strong bg-card/60 px-4 py-8 text-center text-xs text-muted-foreground">
                  {t('noScreensInFlow')}
                </div>
              ) : (
                <div className="flex flex-wrap items-start gap-3.5">
                  {flow.cards.map((card) => {
                    const change = isDiffEnabled
                      ? cardChangesByKey.get(cardKey(flow.id, card.id))
                      : undefined
                    const isSelected = selectedCardId === card.id
                    const checkedAt = latestCheckedDate(card.views)
                    const freshness = evaluateFreshness(checkedAt, meta.staleAfterDays, now)
                    const isWhenChanged = Boolean(change?.conditions?.when)
                    const isWhereChanged = Boolean(change?.conditions?.where)
                    const isWhoChanged = Boolean(change?.conditions?.who)

                    return (
                      <PickableCard
                        key={card.id}
                        card={card}
                        number={picking?.numberByKey.get(cardKey(flow.id, card.id))}
                        isPicking={picking !== null}
                        className="w-fit max-w-full min-w-[min(100%,360px)]"
                        onShowDetails={() => onSelectCard(flow.id, card.id)}
                      >
                        <BeuiCard
                          size="compact"
                          role="button"
                          tabIndex={0}
                          aria-pressed={picking ? picking.numberByKey.has(cardKey(flow.id, card.id)) : undefined}
                          onClick={(event) => activate(flow.id, card.id, event.shiftKey)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault()
                              activate(flow.id, card.id, event.shiftKey)
                            }
                          }}
                          className={cn(
                            'flex w-full cursor-pointer flex-col gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            change?.type === 'removed' && 'opacity-90',
                            isSelected &&
                              'border-primary ring-2 ring-primary/20 dark:border-indigo-400 dark:ring-indigo-400/25',
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <StepNumber step={stopOf(storyFlow, card.id)?.step} />
                              {areCodesShown && card.code && (
                                <span className="inline-flex shrink-0 items-center rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                                  {card.code}
                                </span>
                              )}
                              <span className="text-[14px] font-semibold tracking-tight text-foreground">
                                <MapText>{card.title}</MapText>
                              </span>
                              {card.subtitle && (
                                <span className="text-[12px] text-muted-foreground">
                                  <MapText>{card.subtitle}</MapText>
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {(areWhoAndRouteShown ? (card.conditions?.who ?? []) : []).map((audienceKey) => (
                                <AudienceBadge
                                  key={audienceKey}
                                  meta={meta}
                                  audienceKey={audienceKey}
                                />
                              ))}
                              <LifecycleBadge lifecycle={card.lifecycle} />
                              {checkedAt && freshness && (
                                <Tooltip
                                  content={
                                    freshness.isStale
                                      ? t('lastChecked', { days: freshness.daysOld, limit: meta.staleAfterDays })
                                      : t('checked', { days: freshness.daysOld })
                                  }
                                  side="top"
                                >
                                  <span
                                    className={cn(
                                      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums',
                                      freshness.isStale
                                        ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300'
                                        : 'border-border bg-muted/60 text-muted-foreground',
                                    )}
                                  >
                                    <Clock className="size-3" />
                                    {checkedAt}
                                  </span>
                                </Tooltip>
                              )}
                              {change && (
                                <DiffStatusBadge
                                  type={change.type}
                                  suffix={
                                    change.type === 'added' ? t('inVersion', { version: targetVersion }) : undefined
                                  }
                                />
                              )}
                            </div>
                          </div>

                          <CardCheckCounts cardId={card.id} />

                          <div inert={picking !== null}>
                            <ScreenSurfaceGrid
                              card={card}
                              columns={meta.columns}
                              metaFrame={meta.frame}
                              resolveImageUrl={resolveImageUrl}
                            />
                          </div>

                          <div className={cn('grid grid-cols-1 gap-2 border-t border-border/70 pt-2.5', areWhoAndRouteShown ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
                            {areWhoAndRouteShown && (
                              <div className="min-w-0">
                                <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                                  {t('who')}
                                </div>
                                <div
                                  className={cn(
                                    'mt-0.5 truncate text-[11.5px] text-secondary-foreground',
                                    isWhoChanged &&
                                      'inline-block max-w-full rounded bg-amber-50 px-1.5 font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
                                  )}
                                >
                                  <ConditionText value={card.conditions?.who} meta={meta} />
                                </div>
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                                {t('when')}
                              </div>
                              <div
                                className={cn(
                                  'mt-0.5 truncate text-[11.5px] text-secondary-foreground',
                                  isWhenChanged &&
                                    'inline-block max-w-full rounded bg-amber-50 px-1.5 font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
                                )}
                              >
                                <ConditionText value={card.conditions?.when} meta={meta} />
                              </div>
                            </div>
                            <div className="min-w-0">
                              <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                                {t('where')}
                              </div>
                              <div
                                className={cn(
                                  'mt-0.5 truncate text-[11.5px] text-secondary-foreground',
                                  isWhereChanged &&
                                    'inline-block max-w-full rounded bg-amber-50 px-1.5 font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
                                )}
                              >
                                <ConditionText value={card.conditions?.where} meta={meta} />
                              </div>
                            </div>
                          </div>
                        </BeuiCard>
                      </PickableCard>
                    )
                  })}

                  {removedCards.map((card) => (
                    <PickableCard
                      key={`removed-${card.id}`}
                      card={card}
                      number={picking?.numberByKey.get(cardKey(flow.id, card.id))}
                      isPicking={picking !== null}
                      className="max-w-full"
                      onShowDetails={() => onSelectCard(flow.id, card.id)}
                    >
                      <BeuiCard
                        size="compact"
                        role="button"
                        tabIndex={0}
                        aria-pressed={picking ? picking.numberByKey.has(cardKey(flow.id, card.id)) : undefined}
                        onClick={(event) => activate(flow.id, card.id, event.shiftKey)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            activate(flow.id, card.id, event.shiftKey)
                          }
                        }}
                        className="flex cursor-pointer flex-col gap-2 rounded-xl border border-dashed border-rose-300 bg-rose-50/40 p-4 text-left opacity-90 transition-opacity hover:opacity-100 dark:border-rose-400/40 dark:bg-rose-950/20"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {areCodesShown && card.code && (
                              <span className="rounded border border-rose-200 bg-rose-100/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-rose-800 line-through dark:border-rose-400/30 dark:bg-rose-500/20 dark:text-rose-200">
                                {card.code}
                              </span>
                            )}
                            <span className="text-[14px] font-semibold text-foreground line-through">
                              <MapText>{card.title}</MapText>
                            </span>
                          </div>
                          <DiffStatusBadge type="removed" suffix={t('inVersion', { version: targetVersion })} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t('presentIn', { version: baseVersion ?? '', what: summaryText(card.conditions?.what) })}
                        </p>
                      </BeuiCard>
                    </PickableCard>
                  ))}
                </div>
              )}
              <ReusedFlowBlocks
                meta={meta}
                flow={flow}
                sources={useSources}
                selectedCardId={selectedCardId}
                selectedUse={selectedUse}
                cardChangesByKey={isDiffEnabled ? cardChangesByKey : NO_CHANGES}
                useChangesByKey={isDiffEnabled ? useChangesByKey : NO_CHANGES}
                picking={picking}
                resolveImageUrl={resolveImageUrl}
                onSelectCard={onSelectCard}
                onOpenFlow={onOpenFlow}
              />
            </section>
          )
        })}
      </div>
    </main>
  )
}

function PickableCard({
  card,
  number,
  isPicking,
  className,
  children,
  onShowDetails,
}: {
  card: Card
  number: number | undefined
  isPicking: boolean
  className: string
  children: ReactNode
  onShowDetails: () => void
}) {
  return (
    <div data-card-id={card.id} className={cn('relative', className)}>
      {children}
      {isPicking && (
        <>
          <StoryPickMark number={number} className="absolute -top-2.5 -left-2.5" />
          <StoryDetailsButton title={card.title} className="absolute -top-2.5 -right-2.5" onClick={onShowDetails} />
        </>
      )}
    </div>
  )
}
