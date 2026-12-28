import type {
  Card,
  CardChange,
  Flow,
  Meta,
} from '@featuremap/schema/browser'
import { useMemo, useState } from 'react'
import { ChevronDown, Code2, GalleryHorizontalEnd, ShieldAlert, X } from 'lucide-react'
import {
  formatCardAgentContextJson,
  formatCardAgentContextMarkdown,
  MISSING_FIELD_LABEL,
} from '../model/agent-context'
import { pickCover } from '../model/cover'
import { formatConditionValue, orderLabels, W5H1_ROWS } from '../model/conditions'
import {
  buildCardFileDiffLines,
  buildConditionFieldDiffs,
  formatDiffCopyText,
} from '../model/spec-diff'
import { Alert, AlertContent, AlertDescription, AlertIcon, AlertTitle } from '../ui/alert'
import { BeforeAfterSlider } from '../ui/before-after-slider'
import { CodeBlock } from '../ui/code-block'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleIndicator,
  CollapsibleTrigger,
} from '../ui/collapsible'
import { CopyButton } from '../ui/copy-button'
import { Drawer } from '../ui/drawer'
import { FileDiff } from '../ui/file-diff'
import { Tooltip } from '../ui/tooltip'
import { useLocale } from '../lib/i18n'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useCoverChoice } from '../lib/cover'
import { cn } from '../lib/utils'
import { AudienceBadge, DiffStatusBadge, LifecycleBadge, WithoutImage } from './badges'
import { CardChecks } from './CardChecks'
import { CardImage } from './CardImage'
import { WireframeMock } from './WireframeMock'

export interface DetailDrawerProps {
  open: boolean
  meta: Meta
  flow: Flow | null
  card: Card | null
  baseCard: Card | undefined
  cardChange: CardChange | undefined
  targetVersion: string
  baseVersion: string | null
  isDiffEnabled: boolean
  isInStory?: boolean
  titleOf?: (cardId: string) => string
  resolveImageUrl?: (path: string) => string
  onToggleStory?: () => void
  onOpenChange: (open: boolean) => void
}

function AgentFieldRow({
  label,
  values,
  tone = 'default',
}: {
  label: string
  values: string[] | undefined
  tone?: 'default' | 'guard'
}) {
  return (
    <div className="flex items-baseline gap-2.5">
      <span className="w-[62px] shrink-0 font-mono text-[10.5px] text-muted-foreground">
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {values && values.length > 0 ? (
          values.map((value) => (
            <code
              key={value}
              className={cn(
                'break-all rounded-md border px-2 py-0.5 font-mono text-[11px]',
                tone === 'guard'
                  ? 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-300'
                  : 'border-border bg-card text-foreground',
              )}
            >
              {value}
            </code>
          ))
        ) : (
          <span className="font-mono text-[11px] text-muted-foreground">
            {MISSING_FIELD_LABEL}
          </span>
        )}
      </div>
    </div>
  )
}

export function DetailDrawer({
  open,
  meta,
  flow,
  card,
  baseCard,
  cardChange,
  targetVersion,
  baseVersion,
  isDiffEnabled,
  isInStory = false,
  titleOf = (cardId) => cardId,
  resolveImageUrl,
  onToggleStory,
  onOpenChange,
}: DetailDrawerProps) {
  const { locale } = useLocale()
  const t = useViewerText()
  const [copyFormat, setCopyFormat] = useState<'markdown' | 'json'>('markdown')
  const [showRawAgentJson, setShowRawAgentJson] = useState(false)

  const effectiveCard = card ?? baseCard ?? null
  const coverChoice = useCoverChoice()
  const comparedColumn = effectiveCard ? pickCover(effectiveCard, meta, coverChoice).column : undefined

  const conditionDiffs = useMemo(() => buildConditionFieldDiffs(cardChange), [cardChange])
  const fileDiffLines = useMemo(
    () => (isDiffEnabled ? buildCardFileDiffLines(cardChange, baseCard, card ?? undefined) : []),
    [isDiffEnabled, cardChange, baseCard, card],
  )

  const agentContextText = useMemo(() => {
    if (!effectiveCard || !flow) return ''
    const input = {
      meta,
      flow,
      card: effectiveCard,
      targetVersion,
      baseVersion: isDiffEnabled ? baseVersion : null,
      cardChange: isDiffEnabled ? cardChange : undefined,
    }
    return copyFormat === 'markdown'
      ? formatCardAgentContextMarkdown(input)
      : formatCardAgentContextJson(input)
  }, [effectiveCard, flow, meta, targetVersion, baseVersion, isDiffEnabled, cardChange, copyFormat])

  const agentJsonPreview = useMemo(() => {
    if (!effectiveCard) return '{}'
    return JSON.stringify(effectiveCard.agent ?? {}, null, 2)
  }, [effectiveCard])

  const filledCount = effectiveCard
    ? W5H1_ROWS.filter(({ field }) => {
        const value = effectiveCard.conditions?.[field]
        if (Array.isArray(value)) return value.length > 0
        return typeof value === 'string' && value.trim().length > 0
      }).length
    : 0

  const renderSliderSide = (
    sideCard: Card | undefined,
    version: string,
    tone: 'before' | 'after',
  ) => {
    if (!sideCard || !comparedColumn) {
      return (
        <div className="fm-hatched flex h-full w-full flex-col items-center justify-center gap-1 bg-muted/70 text-center">
          <span className="font-mono text-[10.5px] font-semibold uppercase text-muted-foreground">
            {t(tone === 'before' ? 'notInVersion' : 'removedInVersion', { version })}
          </span>
        </div>
      )
    }
    const cover = pickCover(sideCard, meta, { columnKey: comparedColumn.key })
    if (cover.status === 'image' && resolveImageUrl) {
      return <CardImage src={resolveImageUrl(cover.image)} alt={`${sideCard.title} v${version}`} className="size-full" />
    }
    const wireframe = (
      <WireframeMock
        card={sideCard}
        column={comparedColumn}
        view={cover.view}
        versionLabel={`v${version}`}
        compact
        tone={tone}
      />
    )
    return (
      <div
        className={cn(
          'flex h-full w-full items-center justify-center px-3 pt-6 pb-2',
          tone === 'before' ? 'bg-muted/80 dark:bg-[#0f1118]' : 'bg-indigo-50/40 dark:bg-[#131829]',
        )}
      >
        <div className="w-full max-w-[260px]">
          {cover.status === 'image' ? wireframe : <WithoutImage reason={cover.status}>{wireframe}</WithoutImage>}
        </div>
      </div>
    )
  }

  const ifBlockedDiff = conditionDiffs.get('ifBlocked')
  const agentBindingCount = effectiveCard
    ? [
        ...(effectiveCard.agent?.routes ?? []),
        ...(effectiveCard.agent?.codeRefs ?? []),
        ...(effectiveCard.agent?.guards ?? []),
        ...(effectiveCard.agent?.testRefs ?? []),
      ].length
    : 0

  return (
    <Drawer
      open={open && Boolean(effectiveCard && flow)}
      onOpenChange={onOpenChange}
      side="right"
      ariaLabel={effectiveCard ? t('cardDetails', { title: effectiveCard.title }) : t('screenDetails')}
      backdropClassName="bg-black/8 dark:bg-black/35 backdrop-blur-none"
      className="flex h-full w-full max-w-[468px] flex-col border-l border-border bg-card pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] text-card-foreground shadow-2xl"
    >
      {effectiveCard && flow && (
        <>
          <div className="shrink-0 border-b border-border px-5 pt-4 pb-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {effectiveCard.code && (
                  <span className="inline-flex shrink-0 rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[12px] font-semibold text-foreground">
                    {effectiveCard.code}
                  </span>
                )}
                <h2 className="truncate text-[16px] font-bold tracking-tight text-foreground">
                  {effectiveCard.title}
                </h2>
              </div>
              {onToggleStory && (
                <Tooltip content={t('storyline')} side="bottom">
                  <button
                    type="button"
                    aria-label={t('inStoryline')}
                    aria-pressed={isInStory}
                    onClick={onToggleStory}
                    className={cn(
                      'ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96]',
                      isInStory
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <GalleryHorizontalEnd className="size-4" />
                  </button>
                </Tooltip>
              )}
              <button
                type="button"
                aria-label={t('closeDetails')}
                onClick={() => onOpenChange(false)}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96]"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {effectiveCard.subtitle ? `${effectiveCard.subtitle} · ` : ''}
              {flow.group ? `${flow.group} / ` : ''}
              {t('flowName', { title: flow.title })}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {isDiffEnabled && cardChange && (
                <DiffStatusBadge
                  type={cardChange.type}
                  suffix={
                    cardChange.type === 'added'
                      ? t('inVersion', { version: targetVersion })
                      : cardChange.type === 'removed'
                        ? t('fromVersion', { version: baseVersion ?? '' })
                        : t('againstVersion', { version: baseVersion ?? '' })
                  }
                />
              )}
              <LifecycleBadge lifecycle={effectiveCard.lifecycle} />
              {(effectiveCard.conditions?.who ?? []).map((key) => (
                <AudienceBadge key={key} meta={meta} audienceKey={key} />
              ))}
              {effectiveCard.lifecycle?.since && (
                <span className="rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                  {t('since', { version: effectiveCard.lifecycle.since })}
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-3.5">
            {isDiffEnabled && baseVersion && (
              <section data-drawer-no-drag>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  <span>{t('beforeAfter')}</span>
                  <span className="font-mono font-semibold normal-case text-foreground">
                    v{baseVersion} → v{targetVersion}
                  </span>
                </div>
                <div className="overflow-hidden rounded-xl border border-border bg-background">
                  <BeforeAfterSlider
                    before={renderSliderSide(baseCard, baseVersion, 'before')}
                    after={renderSliderSide(card ?? undefined, targetVersion, 'after')}
                    defaultValue={50}
                    showLabels
                    hint={false}
                    labels={{
                      before: `v${baseVersion}`,
                      after: `v${targetVersion}`,
                      label: t('compareVersions', { base: baseVersion, target: targetVersion }),
                    }}
                    className="h-[144px] w-full rounded-none border-0"
                  />
                </div>
              </section>
            )}

            {card && <CardChecks cardId={card.id} titleOf={titleOf} />}

            <section>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                <span>{t('entryConditions')}</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {filledCount} / 6
                </span>
              </div>
              <div className="overflow-hidden rounded-xl border border-border bg-background">
                {W5H1_ROWS.map((row, index) => {
                  const { field } = row
                  const [label, sublabel] = orderLabels(row, locale)
                  const diff = isDiffEnabled ? conditionDiffs.get(field) : undefined
                  const value = effectiveCard.conditions?.[field]
                  const displayValue = formatConditionValue(value, meta)
                  const isMissing = displayValue === MISSING_FIELD_LABEL

                  return (
                    <div
                      key={field}
                      className={cn(
                        'grid grid-cols-[84px_1fr] items-baseline gap-2.5 px-3 py-1.5 text-[12px]',
                        index < W5H1_ROWS.length - 1 && 'border-b border-border/70',
                        diff && 'bg-amber-50/45 dark:bg-amber-500/[0.06]',
                      )}
                    >
                      <span className="flex flex-col leading-tight">
                        <span className="text-[10.5px] font-bold uppercase tracking-[0.04em] text-muted-foreground">
                          {label}
                        </span>
                        <span className="text-[10px] text-muted-foreground/80">{sublabel}</span>
                      </span>
                      <div className="min-w-0 leading-snug text-foreground">
                        {diff ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-rose-100/80 px-1.5 py-0.5 text-[11.5px] text-rose-700 line-through dark:bg-rose-500/20 dark:text-rose-300">
                              {formatConditionValue(diff.before, meta)}
                            </span>
                            <span className="rounded bg-amber-100/90 px-1.5 py-0.5 text-[11.5px] font-medium text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                              {formatConditionValue(diff.after, meta)}
                            </span>
                          </div>
                        ) : field === 'who' &&
                          effectiveCard.conditions?.who &&
                          effectiveCard.conditions.who.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {effectiveCard.conditions.who.map((key) => (
                              <AudienceBadge key={key} meta={meta} audienceKey={key} />
                            ))}
                          </div>
                        ) : (
                          <span className={cn(isMissing && 'italic text-muted-foreground')}>
                            {displayValue}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            <section>
              <Alert
                variant="warning"
                className="rounded-xl border border-amber-200 bg-amber-50/85 px-3.5 py-3 text-amber-950 dark:border-amber-400/35 dark:bg-amber-500/12 dark:text-amber-100"
              >
                <AlertIcon className="text-amber-600 dark:text-amber-300">
                  <ShieldAlert className="size-4" />
                </AlertIcon>
                <AlertContent>
                  <AlertTitle className="text-[11px] font-bold uppercase tracking-[0.05em] text-amber-800 dark:text-amber-300">
                    {t('ifBlocked')}
                  </AlertTitle>
                  <AlertDescription className="mt-1 text-[12.5px] leading-snug text-amber-950 dark:text-amber-100/95">
                    {ifBlockedDiff ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800 line-through dark:bg-rose-500/25 dark:text-rose-200">
                          {formatConditionValue(ifBlockedDiff.before, meta)}
                        </span>
                        <span className="rounded bg-amber-200/70 px-1.5 py-0.5 font-medium text-amber-950 dark:bg-amber-400/25 dark:text-amber-100">
                          {formatConditionValue(ifBlockedDiff.after, meta)}
                        </span>
                      </div>
                    ) : (
                      formatConditionValue(effectiveCard.conditions?.ifBlocked, meta)
                    )}
                  </AlertDescription>
                </AlertContent>
              </Alert>
            </section>

            <section>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                <span>{t('agentContext')}</span>
                <button
                  type="button"
                  onClick={() => setShowRawAgentJson((prev) => !prev)}
                  className="font-mono text-[10.5px] font-semibold normal-case text-primary hover:underline"
                >
                  {showRawAgentJson ? t('structuredView') : t('rawJson')}
                </button>
              </div>
              <Collapsible
                defaultOpen
                className="overflow-hidden rounded-xl border border-border bg-background"
              >
                <CollapsibleTrigger className="flex w-full items-center justify-between border-b border-border/70 bg-card px-3 py-2 text-left text-[12px] font-semibold text-foreground transition-colors hover:bg-muted/60">
                  <span className="inline-flex items-center gap-2">
                    <CollapsibleIndicator>
                      <ChevronDown className="size-3.5 text-muted-foreground" />
                    </CollapsibleIndicator>
                    <Code2 className="size-3.5 text-primary" />
                    agent · <span className="font-mono tabular-nums">{agentBindingCount}</span>{' '}
                    {t('bindings')}
                  </span>
                  <span className="font-mono text-[10.5px] text-muted-foreground">{t('toggle')}</span>
                </CollapsibleTrigger>
                <CollapsibleContent contentClassName="p-2.5">
                  {showRawAgentJson ? (
                    <CodeBlock
                      code={agentJsonPreview}
                      language="json"
                      filename={`${effectiveCard.id}.agent.json`}
                      maxHeight={200}
                    />
                  ) : (
                    <div className="flex flex-col gap-2">
                      <AgentFieldRow label="routes" values={effectiveCard.agent?.routes} />
                      <AgentFieldRow label="codeRefs" values={effectiveCard.agent?.codeRefs} />
                      <AgentFieldRow
                        label="guards"
                        values={effectiveCard.agent?.guards}
                        tone="guard"
                      />
                      <AgentFieldRow label="testRefs" values={effectiveCard.agent?.testRefs} />
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
            </section>

            {isDiffEnabled && fileDiffLines.length > 0 && (
              <section>
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  {t('specDiff')}
                </div>
                <FileDiff
                  file={`${effectiveCard.id}.json`}
                  lines={fileDiffLines}
                  status="complete"
                  defaultOpen={false}
                  collapseOnComplete={false}
                  language="json"
                  maxHeight={220}
                  copyText={formatDiffCopyText(fileDiffLines)}
                />
              </section>
            )}
          </div>

          <div className="shrink-0 border-t border-border bg-card px-5 py-3">
            <div className="flex items-center gap-2">
              <div className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border bg-muted/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setCopyFormat('markdown')}
                  className={cn(
                    'h-7 rounded-md px-2.5 text-[11.5px] font-semibold transition-colors',
                    copyFormat === 'markdown'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  MD
                </button>
                <button
                  type="button"
                  onClick={() => setCopyFormat('json')}
                  className={cn(
                    'h-7 rounded-md px-2.5 text-[11.5px] font-semibold transition-colors',
                    copyFormat === 'json'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  JSON
                </button>
              </div>
              <CopyButton
                value={agentContextText}
                showLabel
                labels={{
                  copy: t('copyAgentContext', { format: copyFormat === 'markdown' ? 'Markdown' : 'JSON' }),
                  copied: t('agentContextCopied'),
                }}
                className="h-9 flex-1 justify-center rounded-lg border-indigo-400/40 bg-primary text-[12.5px] font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 hover:text-primary-foreground"
              />
            </div>
          </div>
        </>
      )}
    </Drawer>
  )
}
