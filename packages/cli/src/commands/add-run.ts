import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  CHECKS_SCHEMA_VERSION,
  FeatureMapValidationError,
  FLOWS_DIR_NAME,
  listCurrentScenarios,
  loadChecks,
  loadFeatureMap,
  parseWith,
  REPLAYS_DIR_NAME,
  resolveTarget,
  ScenarioRunSchema,
  ScenarioSchema,
  STORIES_DIR_NAME,
  VERSIONS_DIR_NAME,
  type ChecksFile,
  type FeatureMapDocument,
  type ParseResult,
  type ResolvedTarget,
  type Scenario,
} from '@featuremap/schema'
import { withMapLock } from '../capture/map-lock.js'
import { stringifyLike, writeAtomically } from '../capture/store.js'
import { describeStaleFiles } from '../checks.js'
import { hintAtCodeElsewhere, openCodeOfMap } from '../git/affected.js'
import { findSha, NoRepositoryError } from '../git/repository.js'
import { formatDate, requirePath, UsageError, type CliIo } from '../io.js'

const RESULTS = ['passed', 'failed', 'blocked']
const NEW_SCENARIO_OPTIONS = ['from', 'to', 'given', 'action', 'expected'] as const
const MAP_FOLDERS = [FLOWS_DIR_NAME, VERSIONS_DIR_NAME, REPLAYS_DIR_NAME, STORIES_DIR_NAME]
const EMPTY_CHECKS_FILE = `${JSON.stringify({ schemaVersion: CHECKS_SCHEMA_VERSION, scenarios: [], runs: [] }, null, 2)}\n`

type NewScenarioOptions = Partial<Record<(typeof NEW_SCENARIO_OPTIONS)[number], string>>

function fail(message: string): never {
  throw new UsageError(`featuremap add-run: ${message}`)
}

function required(value: string | undefined, option: string): string {
  return value || fail(`${option} is missing`)
}

function accept<T>(parsed: ParseResult<T>): T {
  if (!parsed.ok) throw new FeatureMapValidationError(parsed.issues)
  return parsed.value
}

function withoutMissing<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as T
}

function makeScenario(id: string, options: NewScenarioOptions, document: FeatureMapDocument): Scenario {
  const { from, to = from, given, action, expected } = options
  const scenario = accept(parseWith(ScenarioSchema, withoutMissing({ id, version: 1, from, to, given, action, expected }), `scenario "${id}"`))
  const cards = new Set(document.flows.flatMap(({ cards }) => cards.map((card) => card.id)))
  const unknown = [...new Set([scenario.from, scenario.to])].filter((card) => !cards.has(card))
  if (unknown.length > 0) fail(`no card "${unknown.join('", "')}" on the map`)
  return scenario
}

function chooseScenario(id: string, options: NewScenarioOptions, scenarios: readonly Scenario[], document: FeatureMapDocument) {
  const known = listCurrentScenarios(scenarios).find((scenario) => scenario.id === id)
  const describing = NEW_SCENARIO_OPTIONS.filter((name) => options[name] !== undefined)
  if (known && describing.length > 0) {
    fail(
      `scenario "${id}" already exists, so leave out --${describing.join(' and --')}. When the scenario itself changed, add it to the file with version ${known.version + 1} first`,
    )
  }
  if (known) return { scenario: known, isNew: false }
  if (describing.length === 0) {
    fail(`no scenario "${id}" in the checks file. To add it, also pass --from <card> --to <card> --action <text> --expected <text>`)
  }
  return { scenario: makeScenario(id, options, document), isNew: true }
}

function chooseRunId(requested: string | undefined, usual: string, taken: ReadonlySet<string>): string {
  if (requested !== undefined) return taken.has(requested) ? fail(`there is already a run "${requested}". Runs are never replaced, so choose another --id`) : requested
  let id = usual
  for (let count = 2; taken.has(id); count += 1) id = `${usual}-${count}`
  return id
}

async function readTriedCode(
  document: FeatureMapDocument,
  resolved: ResolvedTarget,
  repo: string | undefined,
  checksFiles: readonly string[],
  cwd: string,
): Promise<{ commit?: string; warnings: string[] }> {
  const values = { ...(repo === undefined ? {} : { repo }), ignore: [], shared: [] }
  const code = await openCodeOfMap(document, resolved, values, { command: 'add-run', cwd, settings: undefined }, checksFiles).catch((error: unknown) => {
    if (error instanceof NoRepositoryError) return null
    throw error
  })
  const commit = code && (await findSha(code.repository, 'HEAD'))
  if (!commit) {
    return { warnings: ['no commit was written, because no Git commit was found. Pass --repo <folder of the code>, or nobody can tell later whether the code changed'] }
  }
  const [uncommitted, { staleCodeRefs }] = await Promise.all([code.listCodeChangedSince(commit), code.findCardsChangedSince(commit)])
  const hint = hintAtCodeElsewhere(document, repo, code.repository, staleCodeRefs)
  return {
    commit,
    warnings: [
      ...(uncommitted.length > 0
        ? [`the code has changes that are not in commit ${commit.slice(0, 7)}, so this record does not cover them: ${describeStaleFiles(uncommitted)}`]
        : []),
      ...(hint ? [hint] : []),
    ],
  }
}

function assertOutsideMapFolders(file: string, name: string, { kind, root }: ResolvedTarget): void {
  const [folder, ...rest] = path.relative(root, file).split(path.sep)
  const isPartOfMap = rest.length > 0 && MAP_FOLDERS.includes(folder!) && (kind === 'directory' || folder === VERSIONS_DIR_NAME)
  if (isPartOfMap) fail(`${name} is in ${folder}/, where every JSON file is part of the map. Keep the checks file elsewhere`)
}

export async function addRunCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      checks: { type: 'string', multiple: true, default: [] },
      scenario: { type: 'string' },
      result: { type: 'string' },
      actual: { type: 'string' },
      reason: { type: 'string' },
      environment: { type: 'string' },
      build: { type: 'string' },
      id: { type: 'string' },
      repo: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      given: { type: 'string' },
      action: { type: 'string' },
      expected: { type: 'string' },
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'add-run'))
  const name = required(values.checks[0], '--checks <file>')
  const scenarioId = required(values.scenario, '--scenario <id>')
  const result = required(values.result, '--result <passed|failed|blocked>')
  const actual = required(values.actual, '--actual "<what happened>"')
  if (!RESULTS.includes(result)) fail(`--result must be ${RESULTS.join(', ')} (got "${result}")`)
  if (result === 'blocked' && !values.reason) fail('--result blocked needs --reason "<why it could not be tried>"')

  const document = await loadFeatureMap(target)
  const resolved = await resolveTarget(target)
  const file = path.resolve(io.cwd, name)
  assertOutsideMapFolders(file, name, resolved)

  const { run, warnings } = await withMapLock(resolved.entry, async () => {
    const isStarted = await access(file).then(() => true, () => false)
    const existing = isStarted ? values.checks : values.checks.slice(1)
    const known = await loadChecks(existing, document, io.cwd)
    const { scenario, isNew } = chooseScenario(scenarioId, values, known.scenarios, document)
    const id = chooseRunId(values.id, `${formatDate(io.now())}-${scenarioId}`, new Set(known.runs.map((each) => each.id)))
    const { commit, warnings } = await readTriedCode(document, resolved, values.repo, existing.map((each) => path.resolve(io.cwd, each)), io.cwd)
    const { reason, environment, build } = values
    const ranAt = io.now().toISOString()
    const written = { id, scenarioId, scenarioVersion: scenario.version, ranAt, actual, result, reason, environment, build, commit }
    const run = accept(parseWith(ScenarioRunSchema, withoutMissing(written), `run "${id}"`))

    const original = isStarted ? await readFile(file, 'utf8') : EMPTY_CHECKS_FILE
    const content = JSON.parse(original) as ChecksFile
    const scenarios = isNew ? [...content.scenarios, scenario] : content.scenarios
    await writeAtomically(file, stringifyLike(original, { ...content, scenarios, runs: [...content.runs, run] }))
    return { run, warnings }
  })
  io.stdout(`✓ added run ${run.id} to ${name}: ${run.result}${run.commit ? `, commit ${run.commit.slice(0, 7)}` : ''}\n`)
  for (const warning of warnings) io.stderr(`! ${warning}\n`)
  return 0
}
