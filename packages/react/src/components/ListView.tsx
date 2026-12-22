import type { Card, CardChange, Flow, Meta } from '@featuremap/schema/browser'
import { AlertCircle, Clock } from 'lucide-react'
import { MISSING_FIELD_LABEL } from '../model/agent-context'
import { cardMatchesAudience } from '../model/filter'
import { evaluateFreshness, latestCheckedDate } from '../model/freshness'
import { cardKey } from '../model/versions'
import { Card as BeuiCard } from '../ui/card'
import { Tooltip } from '../ui/tooltip'
import { cn } from '../lib/utils'
import { AudienceBadge, DiffStatusBadge, LifecycleBadge } from './badges'
import { ScreenSurfaceGrid } from './ScreenSurfacePreview'

export interface ListViewProps {
  meta: Meta
  flows: Flow[]
  selectedAudience: string | null
  selectedCardId: string | null
  isDiffEnabled: boolean
  targetVersion: string
  baseVersion: string | null
  cardChangesByKey: ReadonlyMap<string, CardChange>
  removedCardsByFlow: ReadonlyMap<string, Card[]>
  resolveImageUrl?: (path: string) => string
  now: Date
  onSelectCard: (flowId: string, cardId: string) => void
}

function diffBorderClass(type: CardChange['type'] | undefined): string {
  if (type === 'added') return 'border-l-[3px] border-l-emerald-500'
  if (type === 'changed') return 'border-l-[3px] border-l-amber-500'
  if (type === 'removed') return 'border-l-[3px] border-l-rose-500 opacity-90'
  return ''
}

function summaryText(value: string | undefined): string {
  return value && value.trim().length > 0 ? value : MISSING_FIELD_LABEL
}

export function ListView({
  meta,
  flows,
  selectedAudience,
  selectedCardId,
  isDiffEnabled,
  targetVersion,
  baseVersion,
  cardChangesByKey,
  removedCardsByFlow,
  resolveImageUrl,
  now,
  onSelectCard,
}: ListViewProps) {
  const surfaceSummary = meta.columns.map((column) => column.label).join(' · ')

  if (flows.length === 0) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <AlertCircle className="size-6 text-muted-foreground" />
        <p className="text-sm font-semibold text-foreground">No screens match the active filters</p>
        <p className="text-xs text-muted-foreground">
          Try clearing the audience filter or turning off Changed only.
        </p>
      </main>
    )
  }

  return (
    <main className="flex-1 overflow-y-auto px-6 py-5">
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
                        {flow.group}
                      </span>
                    )}
                    <h2 className="text-lg font-bold tracking-tight text-foreground">
                      {flow.title}
                    </h2>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                    {flow.subtitle ? `${flow.subtitle} · ` : ''}
                    <span className="tabular-nums">{totalCount}</span> screens
                    {isDiffEnabled && baseVersion
                      ? ` · Comparing v${targetVersion} against v${baseVersion}`
                      : ` · v${targetVersion}`}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                  <span className="rounded-md border border-border bg-card px-2 py-1 font-medium text-secondary-foreground">
                    {meta.columns.length} surfaces: {surfaceSummary}
                  </span>
                  <span className="rounded-md border border-border bg-card px-2 py-1 font-medium tabular-nums text-secondary-foreground">
                    Stale &gt; {meta.staleAfterDays}d
                  </span>
                </div>
              </div>

              {flow.cards.length === 0 && removedCards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border-strong bg-card/60 px-4 py-8 text-center text-xs text-muted-foreground">
                  No matching screens in this flow.
                </div>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {flow.cards.map((card) => {
                    const change = isDiffEnabled
                      ? cardChangesByKey.get(cardKey(flow.id, card.id))
                      : undefined
                    const isSelected = selectedCardId === card.id
                    const checkedAt = latestCheckedDate(card.views)
                    const freshness = evaluateFreshness(checkedAt, meta.staleAfterDays, now)
                    const whoLabel =
                      card.conditions?.who && card.conditions.who.length > 0
                        ? card.conditions.who
                            .map((key) => meta.audiences[key]?.label ?? key)
                            .join(', ')
                        : MISSING_FIELD_LABEL
                    const isWhenChanged = Boolean(change?.conditions?.when)
                    const isWhereChanged = Boolean(change?.conditions?.where)
                    const isWhoChanged = Boolean(change?.conditions?.who)

                    return (
                      <BeuiCard
                        key={card.id}
                        size="compact"
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectCard(flow.id, card.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            onSelectCard(flow.id, card.id)
                          }
                        }}
                        className={cn(
                          'flex cursor-pointer flex-col gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          diffBorderClass(change?.type),
                          isSelected &&
                            'border-primary ring-2 ring-primary/20 dark:border-indigo-400 dark:ring-indigo-400/25',
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            {card.code && (
                              <span className="inline-flex shrink-0 items-center rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                                {card.code}
                              </span>
                            )}
                            <span className="text-[14px] font-semibold tracking-tight text-foreground">
                              {card.title}
                            </span>
                            {card.subtitle && (
                              <span className="text-[12px] text-muted-foreground">
                                {card.subtitle}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {(card.conditions?.who ?? []).map((audienceKey) => (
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
                                    ? `Last checked ${freshness.daysOld}d ago (threshold ${meta.staleAfterDays}d)`
                                    : `Checked ${freshness.daysOld}d ago`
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
                                  change.type === 'added' ? `in v${targetVersion}` : undefined
                                }
                              />
                            )}
                          </div>
                        </div>

                        <ScreenSurfaceGrid
                          card={card}
                          columns={meta.columns}
                          resolveImageUrl={resolveImageUrl}
                        />

                        <div className="grid grid-cols-1 gap-2 border-t border-border/70 pt-2.5 sm:grid-cols-3">
                          <div className="min-w-0">
                            <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                              누가 · Who
                            </div>
                            <div
                              className={cn(
                                'mt-0.5 truncate text-[11.5px] text-secondary-foreground',
                                isWhoChanged &&
                                  'inline-block max-w-full rounded bg-amber-50 px-1.5 font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
                              )}
                            >
                              {whoLabel}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                              언제 · When
                            </div>
                            <div
                              className={cn(
                                'mt-0.5 truncate text-[11.5px] text-secondary-foreground',
                                isWhenChanged &&
                                  'inline-block max-w-full rounded bg-amber-50 px-1.5 font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
                              )}
                            >
                              {summaryText(card.conditions?.when)}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                              어디서 · Where
                            </div>
                            <div
                              className={cn(
                                'mt-0.5 truncate text-[11.5px] text-secondary-foreground',
                                isWhereChanged &&
                                  'inline-block max-w-full rounded bg-amber-50 px-1.5 font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
                              )}
                            >
                              {summaryText(card.conditions?.where)}
                            </div>
                          </div>
                        </div>
                      </BeuiCard>
                    )
                  })}

                  {removedCards.map((card) => (
                    <BeuiCard
                      key={`removed-${card.id}`}
                      size="compact"
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectCard(flow.id, card.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onSelectCard(flow.id, card.id)
                        }
                      }}
                      className="flex cursor-pointer flex-col gap-2 rounded-xl border border-dashed border-rose-300 border-l-[3px] border-l-rose-500 bg-rose-50/40 p-4 text-left opacity-90 transition-opacity hover:opacity-100 dark:border-rose-400/40 dark:bg-rose-950/20"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {card.code && (
                            <span className="rounded border border-rose-200 bg-rose-100/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-rose-800 line-through dark:border-rose-400/30 dark:bg-rose-500/20 dark:text-rose-200">
                              {card.code}
                            </span>
                          )}
                          <span className="text-[14px] font-semibold text-foreground line-through">
                            {card.title}
                          </span>
                        </div>
                        <DiffStatusBadge type="removed" suffix={`in v${targetVersion}`} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Present in v{baseVersion} ({summaryText(card.conditions?.what)})
                      </p>
                    </BeuiCard>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </main>
  )
}
