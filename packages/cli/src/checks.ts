import path from 'node:path'
import {
  findScenarioEdge,
  listCardChecks,
  listCurrentScenarios,
  loadChecks,
  resolveTarget,
  summarizeCardChecks,
  type Checks,
  type ChecksSummary,
  type EdgeCandidate,
  type FeatureMapDocument,
  type JudgedCheck,
  type QueryMatch,
  type QueryResult,
  type ResolvedTarget,
  type RunFreshness,
  type Scenario,
  type ScenarioEdge,
  type ScenarioVerdict,
  type ShownCheck,
  type ShownChecks,
  type UnknownFreshness,
} from '@featuremap/schema'
import { loadCaptureConfig, type AffectedSettings } from './capture/config.js'
import { CODE_OPTIONS, describeStaleSharedFiles, section, type CodeValues } from './git/affected.js'
import { openFreshnessJudge } from './git/freshness.js'
import { listCardIds } from './flow-selection.js'
import { UsageError, type CliIo } from './io.js'

export const CHECKS_OPTIONS = {
  checks: { type: 'string', multiple: true },
  ...CODE_OPTIONS,
  config: { type: 'string' },
} as const

export interface ChecksValues extends CodeValues {
  checks?: string[]
  config?: string
}

export interface ChecksRequest {
  files: string[]
  map: ResolvedTarget
  code: CodeValues
  settings: AffectedSettings | undefined
  command: string
  cwd: string
}

export interface JudgedChecks {
  checks: Checks
  byCard: ReadonlyMap<string, JudgedCheck[]>
  staleSharedFiles: string[]
  hint?: string
}

type UnlinkedEdge = Exclude<ScenarioEdge, { status: 'linked' }>

export interface ChecksReport {
  scenarios: number
  runs: number
  unlinkedScenarios: Array<{ scenario: string; from: string; to: string; edge: UnlinkedEdge }>
  staleScenarios: Array<{ scenario: string; verdict: ScenarioVerdict; files: string[] }>
  unknownFreshness: Array<{ scenario: string } & Omit<UnknownFreshness, 'status'>>
  staleSharedFiles: string[]
  hint?: string
}

export interface CheckedQueryMatch extends QueryMatch {
  checks: JudgedCheck[]
}

export interface CheckedQueryResult extends QueryResult {
  checks: ChecksSummary
  matches: CheckedQueryMatch[]
}

const NEEDS_CHECKS = ['repo', 'ignore', 'shared', 'config'] as const

export async function parseChecksOptions(
  values: ChecksValues,
  target: string,
  { command, cwd }: { command: string; cwd: string },
  worksAlone: ReadonlyArray<(typeof NEEDS_CHECKS)[number]> = [],
): Promise<ChecksRequest | undefined> {
  const { checks: files, repo, ignore, shared, config } = values
  if (!files) {
    const misplaced = NEEDS_CHECKS.find((name) => !worksAlone.includes(name) && values[name] !== undefined && values[name]?.length !== 0)
    if (misplaced) throw new UsageError(`featuremap ${command}: --${misplaced} needs --checks`)
    return undefined
  }
  const map = await resolveTarget(path.resolve(cwd, target))
  const { affected: settings } = await loadCaptureConfig(map.root, config && path.resolve(cwd, config), command)
  return { files, map, code: { ...(repo !== undefined ? { repo } : {}), ignore, shared }, settings, command, cwd }
}

export async function parseViewerChecksOptions(
  values: ChecksValues & { reader: boolean },
  target: string,
  context: { command: string; cwd: string },
): Promise<ChecksRequest | undefined> {
  if (values.reader && values.checks) {
    throw new UsageError(
      `featuremap ${context.command}: --checks does not work with --reader. The reader page is public, and the checks are notes for your team. Leave one of them out`,
    )
  }
  return parseChecksOptions(values, target, context)
}

export async function judgeChecks({ files, map, code, settings, command, cwd }: ChecksRequest, doc: FeatureMapDocument): Promise<JudgedChecks> {
  const checks = await loadChecks(files, doc, cwd)
  const cardIds = doc.flows.flatMap(({ cards }) => cards.map(({ id }) => id))
  const listed = cardIds.map((id) => [id, listCardChecks(id, checks, doc)] as const)
  const { judge, ...notes } = await openFreshnessJudge(
    doc,
    map,
    code,
    { command, cwd, settings },
    { commits: listed.flatMap(([, cardChecks]) => cardChecks.flatMap(({ commit }) => commit ?? [])), recordFiles: files.map((file) => path.resolve(cwd, file)) },
  )
  const byCard = new Map(
    listed.map(([from, cardChecks]) => [
      from,
      cardChecks.map((check): JudgedCheck => (check.verdict === 'unverified' ? check : { ...check, freshness: judge({ ...check, from }) })),
    ]),
  )
  return { checks, byCard, ...notes }
}

function staysOnCard({ from, to }: Scenario): boolean {
  return from === to
}

export function reportChecks({ checks: { scenarios, runs }, byCard, staleSharedFiles, hint }: JudgedChecks, doc: FeatureMapDocument): ChecksReport {
  const current = listCurrentScenarios(scenarios)
  const judged = [...byCard.values()].flat()
  return {
    scenarios: current.length,
    runs: runs.length,
    unlinkedScenarios: current.flatMap((scenario) => {
      const edge = findScenarioEdge(scenario, doc)
      const needsNoWarning = edge.status === 'linked' || (edge.status === 'missing' && staysOnCard(scenario))
      return needsNoWarning ? [] : [{ scenario: scenario.id, from: scenario.from, to: scenario.to, edge }]
    }),
    staleScenarios: judged.flatMap(({ id, verdict, freshness }) =>
      freshness?.status === 'stale' ? [{ scenario: id, verdict, files: freshness.files }] : [],
    ),
    unknownFreshness: judged.flatMap(({ id, freshness }) => {
      if (freshness?.status !== 'unknown') return []
      const { status: _status, ...why } = freshness
      return [{ scenario: id, ...why }]
    }),
    staleSharedFiles,
    ...(hint ? { hint } : {}),
  }
}

export function describeChecks({ scenarios, runs }: ChecksReport): string {
  return `checks: ${scenarios} scenario${scenarios === 1 ? '' : 's'}, ${runs} run${runs === 1 ? '' : 's'}\n`
}

export function describeCandidates(candidates: readonly EdgeCandidate[]): string {
  return candidates.map(({ label, surface }) => `${label ? `"${label}"` : '(no label)'}${surface ? ` (${surface})` : ''}`).join(', ')
}

export function describeEdgeWarnings({ unlinkedScenarios }: ChecksReport): string {
  const lines = unlinkedScenarios.map(({ scenario, from, to, edge }) => {
    const reason = edge.status === 'missing' ? 'no edge' : `${edge.candidates.length} edges: ${describeCandidates(edge.candidates)}`
    return `    ${scenario}: ${from} -> ${to}, ${reason}\n`
  })
  return lines.length === 0 ? '' : `! these scenarios do not point to exactly one edge of the map:\n${lines.join('')}`
}

const WHY_UNKNOWN: Record<UnknownFreshness['reason'], string> = {
  'no-repository': 'the map is not in a Git repository, or Git cannot open it',
  'no-commit': 'the run has no commit',
  'commit-not-found': 'the commit of the run is not in this repository (in a shallow clone, run git fetch --unshallow)',
  'no-code-refs': 'no agent.codeRefs on',
  'unmatched-code-refs': 'an agent.codeRefs entry matches no file on',
}

export function describeUnknownFreshness(unknown: Omit<UnknownFreshness, 'status'> & { cards?: string[] }): string {
  return [WHY_UNKNOWN[unknown.reason], ...(unknown.cards ? [unknown.cards.join(', ')] : [])].join(' ')
}

const MOST_FILES_SHOWN = 5

export function describeStaleFiles(files: readonly string[]): string {
  const hidden = files.length - MOST_FILES_SHOWN
  return `${files.slice(0, MOST_FILES_SHOWN).join(', ')}${hidden > 0 ? ` and ${hidden} more` : ''}`
}

export function describeCodeSettingWarnings({ staleSharedFiles, hint }: Pick<JudgedChecks, 'staleSharedFiles' | 'hint'>): string {
  return `${describeStaleSharedFiles(staleSharedFiles)}${hint ? `! ${hint}\n` : ''}`
}

export function describeFreshnessWarnings({ staleScenarios, unknownFreshness, staleSharedFiles, hint }: ChecksReport): string {
  const scenariosByReason = new Map<string, string[]>()
  for (const { scenario, ...unknown } of unknownFreshness) {
    const reason = describeUnknownFreshness(unknown)
    scenariosByReason.set(reason, [...(scenariosByReason.get(reason) ?? []), scenario])
  }
  return [
    section(
      'stale: the code changed after the run, so the result may no longer hold:',
      staleScenarios.map(({ scenario, verdict, files }) => `${scenario} (${verdict}): ${describeStaleFiles(files)}`),
    ),
    section(
      'cannot tell whether the code changed after the run:',
      [...scenariosByReason].map(([reason, scenarios]) => `${reason}: ${scenarios.join(', ')}`),
    ),
    describeCodeSettingWarnings({ staleSharedFiles, hint }),
  ].join('')
}

export function addChecks(result: QueryResult, { byCard }: JudgedChecks): CheckedQueryResult {
  const checksByCard = new Map(result.matches.map(({ id }) => [id, byCard.get(id) ?? []]))
  return {
    ...result,
    checks: summarizeCardChecks([...checksByCard.values()].flat()),
    matches: result.matches.map((match) => ({ ...match, checks: checksByCard.get(match.id) ?? [] })),
  }
}

function showFreshness(freshness: RunFreshness): NonNullable<ShownCheck['freshness']> {
  if (freshness.status !== 'stale') return freshness
  return { status: 'stale', files: freshness.files.slice(0, MOST_FILES_SHOWN), fileCount: freshness.files.length }
}

function toShownCheck({ id, version, to, given, action, expected, verdict, ranAt, actual, reason, environment, build, freshness, earlierRun }: JudgedCheck): ShownCheck {
  return {
    id,
    version,
    to,
    given,
    action,
    expected,
    verdict,
    ranAt,
    actual,
    reason,
    environment,
    build,
    freshness: freshness && showFreshness(freshness),
    earlierRun: earlierRun && {
      scenarioVersion: earlierRun.scenarioVersion,
      result: earlierRun.result,
      ranAt: earlierRun.ranAt,
      to: earlierRun.to,
      given: earlierRun.given,
      action: earlierRun.action,
      expected: earlierRun.expected,
      actual: earlierRun.actual,
      reason: earlierRun.reason,
      environment: earlierRun.environment,
      build: earlierRun.build,
    },
  }
}

function toShownChecks({ byCard }: JudgedChecks): ShownChecks {
  return Object.fromEntries([...byCard].filter(([, checks]) => checks.length > 0).map(([card, checks]) => [card, checks.map(toShownCheck)]))
}

function keepChecksBetween(byCard: JudgedChecks['byCard'], cardIds: ReadonlySet<string>): { byCard: JudgedChecks['byCard']; leftOut: string[] } {
  const isShown = (check: JudgedCheck) => cardIds.has(check.to)
  const withoutOutsideRun = ({ earlierRun, ...check }: JudgedCheck): JudgedCheck =>
    earlierRun && cardIds.has(earlierRun.from) && cardIds.has(earlierRun.to) ? { ...check, earlierRun } : check
  const ofShownCards = [...byCard].filter(([card]) => cardIds.has(card))
  return {
    byCard: new Map(ofShownCards.map(([card, checks]) => [card, checks.filter(isShown).map(withoutOutsideRun)])),
    leftOut: ofShownCards.flatMap(([, checks]) => checks.filter((check) => !isShown(check)).map(({ id }) => id)),
  }
}

export async function loadShownChecks(
  request: ChecksRequest | undefined,
  doc: FeatureMapDocument,
  warn: (text: string) => void,
  selection?: FeatureMapDocument,
): Promise<ShownChecks | undefined> {
  if (!request) return undefined
  const judged = await judgeChecks(request, doc)
  const { byCard, leftOut } = selection ? keepChecksBetween(judged.byCard, listCardIds(selection)) : { byCard: judged.byCard, leftOut: [] }
  const warnings = [
    describeCodeSettingWarnings(judged),
    section('these scenarios lead to a card of another flow and are left out:', leftOut),
  ].join('')
  if (warnings) warn(warnings)
  return toShownChecks({ ...judged, byCard })
}
