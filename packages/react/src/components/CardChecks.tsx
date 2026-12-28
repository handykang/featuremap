import type { ShownCheck } from '@featuremap/schema/browser'
import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCardChecks } from '../lib/checks'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useLocale } from '../lib/i18n'
import { cn } from '../lib/utils'
import { formatRunTime } from '../model/checks'
import type { ViewerTextKey } from '../model/viewer-text'
import { Collapsible, CollapsibleContent, CollapsibleIndicator, CollapsibleTrigger } from '../ui/collapsible'
import { CheckCounts, CheckLabel } from './CheckMarks'

type Freshness = NonNullable<ShownCheck['freshness']>
type EarlierRun = NonNullable<ShownCheck['earlierRun']>
type RunFacts = Partial<Pick<ShownCheck, 'given' | 'actual' | 'reason' | 'ranAt' | 'environment' | 'build'>> & Pick<ShownCheck, 'expected'>

export interface CardChecksProps {
  cardId: string
  titleOf: (cardId: string) => string
}

export function CardChecks({ cardId, titleOf }: CardChecksProps): ReactNode {
  const t = useViewerText()
  const checks = useCardChecks(cardId)
  if (!checks) return null
  return (
    <section data-testid="card-checks" aria-label={t('checks')}>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-[11px] font-bold tracking-[0.06em] text-muted-foreground uppercase">{t('checks')}</span>
        <CheckCounts checks={checks} className="flex-wrap" />
      </div>
      {checks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-strong px-3 py-2.5 text-[12px] text-muted-foreground">{t('noScenarios')}</p>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-border bg-background">
          {checks.map((check) => (
            <ScenarioItem key={check.id} check={check} titleOf={titleOf} />
          ))}
        </ul>
      )}
    </section>
  )
}

function ScenarioItem({ check, titleOf }: { check: ShownCheck; titleOf: CardChecksProps['titleOf'] }) {
  const t = useViewerText()
  const { earlierRun, freshness } = check
  return (
    <li className="flex flex-col gap-2 border-b border-border/70 px-3 py-2.5 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <CheckLabel mark={check.verdict} />
        {freshness?.status === 'stale' && <CheckLabel mark="stale" />}
        <span className="ml-auto min-w-0 font-mono text-[10px] break-all text-muted-foreground">
          {check.id} · {t('scenarioVersion', { version: check.version })}
        </span>
      </div>
      <ActionLine action={check.action} to={titleOf(check.to)} />
      <RunDetails run={check} />
      {freshness && <FreshnessNote freshness={freshness} titleOf={titleOf} />}
      {earlierRun && <EarlierResult run={earlierRun} titleOf={titleOf} />}
    </li>
  )
}

function ActionLine({ action, to }: { action: string; to: string }) {
  return (
    <p className="text-[13px] leading-snug font-semibold break-keep wrap-anywhere text-foreground">
      {action} <span className="font-medium text-muted-foreground">→ {to}</span>
    </p>
  )
}

function RunDetails({ run }: { run: RunFacts }) {
  const t = useViewerText()
  const { locale } = useLocale()
  const place = [run.environment, run.build && t('buildName', { build: run.build })].filter(Boolean).join(' · ')
  const rows: Array<[ViewerTextKey, ReactNode]> = [
    ['checkGiven', run.given],
    ['checkExpected', run.expected],
    ['checkActual', run.actual],
    ['checkReason', run.reason],
    [
      'checkRanAt',
      run.ranAt && (
        <>
          <time dateTime={run.ranAt}>{formatRunTime(run.ranAt, locale)}</time>
          {place && ` · ${place}`}
        </>
      ),
    ],
  ]
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] leading-snug">
      {rows.map(([label, value]) =>
        value ? (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{t(label)}</dt>
            <dd className="min-w-0 break-keep wrap-anywhere text-foreground">{value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}

const WHY_UNKNOWN: Record<Extract<Freshness, { status: 'unknown' }>['reason'], ViewerTextKey> = {
  'no-repository': 'unknownNoRepository',
  'no-commit': 'unknownNoCommit',
  'commit-not-found': 'unknownCommitNotFound',
  'no-code-refs': 'unknownNoCodeRefs',
  'unmatched-code-refs': 'unknownUnmatchedCodeRefs',
}

const NOTE = 'rounded-lg border px-2.5 py-2 text-[11.5px] leading-snug'

function FreshnessNote({ freshness, titleOf }: { freshness: Freshness; titleOf: CardChecksProps['titleOf'] }) {
  const t = useViewerText()
  if (freshness.status === 'fresh') return <p className="text-[11.5px] text-muted-foreground">{t('freshNote')}</p>
  if (freshness.status === 'unknown') {
    const cards = 'cards' in freshness ? freshness.cards.map(titleOf).join(', ') : ''
    return (
      <div className={cn(NOTE, 'border-border bg-muted/50 text-secondary-foreground')}>
        <CheckLabel mark="unknownFreshness" />
        <p className="mt-1">{t(WHY_UNKNOWN[freshness.reason], { cards })}</p>
      </div>
    )
  }
  const hiddenCount = freshness.fileCount - freshness.files.length
  return (
    <div className={cn(NOTE, 'border-amber-200 bg-amber-50/85 text-amber-950 dark:border-amber-400/35 dark:bg-amber-500/12 dark:text-amber-100')}>
      <p>{t('staleNote')}</p>
      <ul className="mt-1 font-mono text-[10.5px] break-all">
        {freshness.files.map((file) => (
          <li key={file}>{file}</li>
        ))}
        {hiddenCount > 0 && <li>{t('moreFiles', { count: hiddenCount })}</li>}
      </ul>
    </div>
  )
}

function EarlierResult({ run, titleOf }: { run: EarlierRun; titleOf: CardChecksProps['titleOf'] }) {
  const t = useViewerText()
  return (
    <Collapsible className="overflow-hidden rounded-lg border border-border bg-card">
      <CollapsibleTrigger className="min-h-9 gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px] focus-visible:ring-inset">
        <span>{t('earlierResult', { version: run.scenarioVersion })}</span>
        <CheckLabel mark={run.result} />
        <CollapsibleIndicator>
          <ChevronDown className="size-3.5" />
        </CollapsibleIndicator>
      </CollapsibleTrigger>
      <CollapsibleContent contentClassName="flex flex-col gap-2 border-t border-border/70 px-2.5 py-2">
        <ActionLine action={run.action} to={titleOf(run.to)} />
        <RunDetails run={run} />
      </CollapsibleContent>
    </Collapsible>
  )
}
