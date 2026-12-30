import type { ChecksFile, Scenario, ScenarioRun } from './checks-schema.js'
import type { ValidationIssue } from './errors.js'
import type { Edge, FeatureMapDocument } from './schema.js'
import { listCardLinks } from './uses.js'

export interface NamedChecksFile {
  file: string
  content: ChecksFile
}

export interface Checks {
  scenarios: Scenario[]
  runs: ScenarioRun[]
}

export type EdgeCandidate = Pick<Edge, 'label' | 'surface'>

export type ScenarioEdge =
  | ({ status: 'linked' } & EdgeCandidate)
  | { status: 'missing' }
  | { status: 'ambiguous'; candidates: EdgeCandidate[] }

export type ScenarioVerdict = ScenarioRun['result'] | 'unverified'

export type EarlierRun = Omit<ScenarioRun, 'scenarioId'> & Pick<Scenario, 'from' | 'to' | 'given' | 'action' | 'expected'>

export interface CardCheck extends Omit<Scenario, 'from'> {
  edge: ScenarioEdge
  verdict: ScenarioVerdict
  runId?: string
  ranAt?: string
  actual?: string
  reason?: string
  environment?: string
  build?: string
  commit?: string
  earlierRun?: EarlierRun
}

export type UnknownFreshness =
  | { status: 'unknown'; reason: 'no-repository' | 'no-commit' | 'commit-not-found' }
  | { status: 'unknown'; reason: 'no-code-refs' | 'unmatched-code-refs'; cards: string[] }

export type RunFreshness = { status: 'fresh' } | { status: 'stale'; files: string[] } | UnknownFreshness

export interface JudgedCheck extends CardCheck {
  freshness?: RunFreshness
}

export interface ShownCheck
  extends Pick<JudgedCheck, 'id' | 'version' | 'to' | 'given' | 'action' | 'expected' | 'verdict' | 'ranAt' | 'actual' | 'reason' | 'environment' | 'build'> {
  freshness?: Exclude<RunFreshness, { status: 'stale' }> | { status: 'stale'; files: string[]; fileCount: number }
  earlierRun?: Pick<EarlierRun, 'scenarioVersion' | 'result' | 'ranAt' | 'to' | 'given' | 'action' | 'expected' | 'actual' | 'reason' | 'environment' | 'build'>
}

export type ShownChecks = Record<string, ShownCheck[]>

export interface ChecksSummary extends Record<ScenarioVerdict, number> {
  scenarios: number
  withCurrentRun: number
  stale: number
  unknownFreshness: number
}

interface Located<T> {
  value: T
  file: string
  path: string
}

const RESULTS_WORST_FIRST: ReadonlyArray<ScenarioRun['result']> = ['failed', 'blocked', 'passed']

function locate<T>(files: readonly NamedChecksFile[], key: 'scenarios' | 'runs', listOf: (content: ChecksFile) => T[]): Located<T>[] {
  return files.flatMap(({ file, content }) => listOf(content).map((value, index) => ({ value, file, path: `${key}[${index}]` })))
}

function scenarioKey(id: string, version: number): string {
  return JSON.stringify([id, version])
}

function mergeByKey<T>(
  entries: readonly Located<T>[],
  keyOf: (value: T) => string,
  describeConflict: (known: Located<T>, repeated: Located<T>) => string | null,
): { merged: Located<T>[]; issues: ValidationIssue[] } {
  const entriesByKey = new Map<string, Located<T>[]>()
  for (const entry of entries) {
    const key = keyOf(entry.value)
    entriesByKey.set(key, [...(entriesByKey.get(key) ?? []), entry])
  }
  const merged: Located<T>[] = []
  const issues: ValidationIssue[] = []
  for (const [first, ...repeats] of entriesByKey.values()) {
    if (!first) continue
    merged.push(first)
    for (const [index, repeated] of repeats.entries()) {
      const inSameFile = [first, ...repeats.slice(0, index)].find(({ file }) => file === repeated.file)
      const message = describeConflict(inSameFile ?? first, repeated)
      if (message) issues.push({ file: repeated.file, path: repeated.path, message })
    }
  }
  return { merged, issues }
}

function hasSameContent(a: Scenario | ScenarioRun, b: Scenario | ScenarioRun): boolean {
  const inKeyOrder = (value: object) => JSON.stringify(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)))
  return inKeyOrder(a) === inKeyOrder(b)
}

function describeRepeatedScenario(first: Located<Scenario>, repeated: Located<Scenario>): string | null {
  const isCopyInAnotherFile = first.file !== repeated.file && hasSameContent(first.value, repeated.value)
  if (isCopyInAnotherFile) return null
  const { id, version } = repeated.value
  return `duplicate scenario "${id}" version ${version}, already in ${first.file}: ${first.path}; when the scenario changes, keep the old entry and add one with a higher version`
}

function describeRepeatedRun(first: Located<ScenarioRun>, repeated: Located<ScenarioRun>): string | null {
  if (hasSameContent(first.value, repeated.value)) return null
  return `run "${repeated.value.id}" has different content in ${first.file}: ${first.path}; give each run its own id`
}

export function listCurrentScenarios(scenarios: readonly Scenario[]): Scenario[] {
  const current = new Map<string, Scenario>()
  for (const scenario of scenarios) {
    const known = current.get(scenario.id)
    if (!known || scenario.version > known.version) current.set(scenario.id, scenario)
  }
  return [...current.values()]
}

function findUnknownCards(scenarios: readonly Located<Scenario>[], doc: FeatureMapDocument): ValidationIssue[] {
  const cardIds = new Set(doc.flows.flatMap(({ cards }) => cards.map(({ id }) => id)))
  const current = new Set(listCurrentScenarios(scenarios.map(({ value }) => value)))
  return scenarios
    .filter(({ value }) => current.has(value))
    .flatMap(({ value, file, path }) =>
      (['from', 'to'] as const)
        .filter((end) => !cardIds.has(value[end]))
        .map((end) => ({ file, path: `${path}.${end}`, message: `card "${value[end]}" does not exist in any flow` })),
    )
}

function findUnknownScenarios(runs: readonly Located<ScenarioRun>[], scenarios: readonly Located<Scenario>[]): ValidationIssue[] {
  const ids = new Set(scenarios.map(({ value }) => value.id))
  const versions = new Set(scenarios.map(({ value }) => scenarioKey(value.id, value.version)))
  return runs.flatMap(({ value: { scenarioId, scenarioVersion }, file, path }) => {
    if (!ids.has(scenarioId)) return [{ file, path: `${path}.scenarioId`, message: `scenario "${scenarioId}" does not exist` }]
    if (versions.has(scenarioKey(scenarioId, scenarioVersion))) return []
    const message = `scenario "${scenarioId}" has no version ${scenarioVersion}; keep every version that has runs in scenarios[]`
    return [{ file, path: `${path}.scenarioVersion`, message }]
  })
}

export function mergeChecks(
  files: readonly NamedChecksFile[],
  doc: FeatureMapDocument,
): { ok: true; value: Checks } | { ok: false; issues: ValidationIssue[] } {
  const scenarios = mergeByKey(
    locate(files, 'scenarios', (content) => content.scenarios),
    ({ id, version }) => scenarioKey(id, version),
    describeRepeatedScenario,
  )
  const runs = mergeByKey(
    locate(files, 'runs', (content) => content.runs),
    ({ id }) => id,
    describeRepeatedRun,
  )
  const issues = [
    ...scenarios.issues,
    ...runs.issues,
    ...findUnknownCards(scenarios.merged, doc),
    ...findUnknownScenarios(runs.merged, scenarios.merged),
  ]
  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, value: { scenarios: scenarios.merged.map(({ value }) => value), runs: runs.merged.map(({ value }) => value) } }
}

function toCandidate({ label, surface }: Edge): EdgeCandidate {
  return { ...(label ? { label } : {}), ...(surface ? { surface } : {}) }
}

export function findScenarioEdge({ from, to }: Pick<Scenario, 'from' | 'to'>, doc: FeatureMapDocument): ScenarioEdge {
  const candidates = listCardLinks(doc.flows)
    .filter((link) => link.from === from && link.to === to)
    .map(toCandidate)
  const [first, ...others] = candidates
  if (!first) return { status: 'missing' }
  return others.length === 0 ? { status: 'linked', ...first } : { status: 'ambiguous', candidates }
}

function secondFractionOf(ranAt: string): number {
  return Number(`0${/\.\d+/.exec(ranAt)?.[0] ?? ''}`)
}

function compareLatestFirst(a: ScenarioRun, b: ScenarioRun): number {
  return (
    Date.parse(b.ranAt) - Date.parse(a.ranAt) ||
    secondFractionOf(b.ranAt) - secondFractionOf(a.ranAt) ||
    RESULTS_WORST_FIRST.indexOf(a.result) - RESULTS_WORST_FIRST.indexOf(b.result) ||
    (a.id < b.id ? -1 : 1)
  )
}

function findLatestRun(runs: readonly ScenarioRun[]): ScenarioRun | undefined {
  return [...runs].sort(compareLatestFirst)[0]
}

function findEarlierRun({ id, version }: Scenario, { scenarios, runs }: Checks): EarlierRun | undefined {
  const latest = findLatestRun(runs.filter((run) => run.scenarioId === id && run.scenarioVersion !== version))
  const judgedBy = scenarios.find((scenario) => scenario.id === id && scenario.version === latest?.scenarioVersion)
  if (!latest || !judgedBy) return undefined
  const { scenarioId: _known, ...run } = latest
  const { from, to, given, action, expected } = judgedBy
  return { ...run, from, to, ...(given ? { given } : {}), action, expected }
}

function toCardCheck(scenario: Scenario, checks: Checks, doc: FeatureMapDocument): CardCheck {
  const { from: _card, ...described } = scenario
  const edge = findScenarioEdge(scenario, doc)
  const latest = findLatestRun(checks.runs.filter((run) => run.scenarioId === scenario.id && run.scenarioVersion === scenario.version))
  if (!latest) {
    const earlierRun = findEarlierRun(scenario, checks)
    return { ...described, edge, verdict: 'unverified', ...(earlierRun ? { earlierRun } : {}) }
  }
  const { id: runId, scenarioId: _id, scenarioVersion: _version, result: verdict, ...observed } = latest
  return { ...described, edge, verdict, runId, ...observed }
}

export function listCardChecks(cardId: string, checks: Checks, doc: FeatureMapDocument): CardCheck[] {
  return listCurrentScenarios(checks.scenarios)
    .filter(({ from }) => from === cardId)
    .map((scenario) => toCardCheck(scenario, checks, doc))
}

type Summarizable = Pick<JudgedCheck, 'verdict'> & { freshness?: Pick<RunFreshness, 'status'> }

export function summarizeCardChecks(cardChecks: readonly Summarizable[]): ChecksSummary {
  const count = (verdict: ScenarioVerdict) => cardChecks.filter((check) => check.verdict === verdict).length
  const countFreshness = (status: RunFreshness['status']) => cardChecks.filter(({ freshness }) => freshness?.status === status).length
  const unverified = count('unverified')
  return {
    scenarios: cardChecks.length,
    withCurrentRun: cardChecks.length - unverified,
    passed: count('passed'),
    failed: count('failed'),
    blocked: count('blocked'),
    unverified,
    stale: countFreshness('stale'),
    unknownFreshness: countFreshness('unknown'),
  }
}
