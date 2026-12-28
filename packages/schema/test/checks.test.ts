import { describe, expect, it } from 'vitest'
import {
  ChecksFileSchema,
  findScenarioEdge,
  listCardChecks,
  mergeChecks,
  summarizeCardChecks,
  type Checks,
  type Scenario,
  type ScenarioRun,
} from '../src/index.js'
import { makeDocument, makeFlow } from './factories.js'

const doc = makeDocument()

function makeScenario(overrides: Partial<Scenario> = {}): Scenario {
  return { id: 'go-next', version: 1, from: 'card-a', to: 'card-b', action: 'Press Next', expected: 'Card B opens', ...overrides }
}

function makeRun(overrides: Partial<ScenarioRun> = {}): ScenarioRun {
  return {
    id: 'run-1',
    scenarioId: 'go-next',
    scenarioVersion: 1,
    ranAt: '2026-01-02T09:00:00Z',
    actual: 'Card B opened',
    result: 'passed',
    ...overrides,
  } as ScenarioRun
}

function makeFile(scenarios: Scenario[], runs: ScenarioRun[] = [], file = 'checks.json') {
  return { file, content: { schemaVersion: 1 as const, scenarios, runs } }
}

function issuesOf(...files: Array<ReturnType<typeof makeFile>>) {
  const merged = mergeChecks(files, doc)
  return merged.ok ? [] : merged.issues.map(({ file, path, message }) => `${file} ${path}: ${message}`)
}

function checkOf(checks: Checks) {
  return listCardChecks('card-a', checks, doc)[0]!
}

describe('ChecksFileSchema', () => {
  const accepts = (scenarios: unknown[], runs: unknown[], rest: object = {}) =>
    ChecksFileSchema.safeParse({ schemaVersion: 1, scenarios, runs, ...rest }).success

  it('accepts a complete file', () => {
    const run = makeRun({ result: 'blocked', reason: 'No test account', environment: 'staging', build: '12', commit: 'a'.repeat(40), ranAt: '2026-01-02T18:00:00.250+09:00' })

    expect(accepts([makeScenario({ given: 'Signed in' })], [run], { $schema: './v1-checks.json' })).toBe(true)
  })

  it.each<[string, object]>([
    ['a blocked run without a reason', { result: 'blocked' }],
    ['unverified as a written result', { result: 'unverified' }],
    ['an address as the environment', { environment: 'https://example.com' }],
    ['a short commit, which can become ambiguous', { commit: 'abc1234' }],
    ['a branch as the commit', { commit: 'main' }],
    ['a day without a time', { ranAt: '2026-01-02' }],
    ['a time without a time zone', { ranAt: '2026-01-02T09:00:00' }],
    ['the name of the person who ran it', { ranBy: 'Someone' }],
    ['an empty actual', { actual: '' }],
  ])('rejects %s', (_name, overrides) => {
    expect(accepts([makeScenario()], [{ ...makeRun(), ...overrides }])).toBe(false)
  })

  it.each<[string, object]>([
    ['version 0', { version: 0 }],
    ['a version that is not a whole number', { version: 1.5 }],
    ['a verdict on the scenario', { result: 'passed' }],
  ])('rejects a scenario with %s', (_name, overrides) => {
    expect(accepts([{ ...makeScenario(), ...overrides }], [])).toBe(false)
  })

  it('rejects another schemaVersion', () => {
    expect(accepts([], [], { schemaVersion: '1.0' })).toBe(false)
  })
})

describe('mergeChecks', () => {
  it('reports unknown cards, scenarios and scenario versions', () => {
    const runs = [makeRun({ scenarioId: 'gone' }), makeRun({ id: 'run-2', scenarioVersion: 2 })]

    expect(issuesOf(makeFile([makeScenario({ from: 'x', to: 'y' })], runs))).toEqual([
      'checks.json scenarios[0].from: card "x" does not exist in any flow',
      'checks.json scenarios[0].to: card "y" does not exist in any flow',
      'checks.json runs[0].scenarioId: scenario "gone" does not exist',
      'checks.json runs[1].scenarioVersion: scenario "go-next" has no version 2; keep every version that has runs in scenarios[]',
    ])
  })

  it('keeps an old version whose card has left the map, so its runs can still be read', () => {
    const scenarios = [makeScenario({ to: 'removed-card' }), makeScenario({ version: 2 })]

    expect(issuesOf(makeFile(scenarios, [makeRun()]))).toEqual([])
  })

  it('rejects the same scenario version twice in one file, also when nothing differs', () => {
    expect(issuesOf(makeFile([makeScenario(), makeScenario()]))).toEqual([
      expect.stringContaining('checks.json scenarios[1]: duplicate scenario "go-next" version 1, already in checks.json: scenarios[0]'),
    ])
  })

  it.each([0, 1])('finds a scenario repeated in one of two files in any file order (%i)', (first) => {
    const files = [makeFile([makeScenario()], [], 'a.json'), makeFile([makeScenario(), makeScenario()], [], 'b.json')]

    expect(issuesOf(files[first]!, files[1 - first]!)).toEqual([expect.stringMatching(/^b\.json scenarios\[1\]: duplicate/)])
  })

  it('takes a scenario copied to another file once, but not when it differs', () => {
    const original = makeFile([makeScenario()], [], 'a.json')

    expect(mergeChecks([original, makeFile([makeScenario()], [], 'b.json')], doc)).toMatchObject({ value: { scenarios: [makeScenario()] } })
    expect(issuesOf(original, makeFile([makeScenario({ expected: 'Other' })], [], 'b.json'))).toEqual([
      expect.stringContaining('b.json scenarios[0]: duplicate scenario'),
    ])
  })

  it.each(['checks.json', 'other.json'])('counts a run repeated in %s once, whatever the order of its keys', (file) => {
    const reordered = Object.fromEntries(Object.entries(makeRun()).reverse()) as ScenarioRun
    const files =
      file === 'checks.json'
        ? [makeFile([makeScenario()], [makeRun(), reordered])]
        : [makeFile([makeScenario()], [makeRun()]), makeFile([], [reordered], file)]

    expect(mergeChecks(files, doc)).toEqual({ ok: true, value: { scenarios: [makeScenario()], runs: [makeRun()] } })
  })

  it.each(['checks.json', 'other.json'])('reports a run id with different content in %s', (file) => {
    const changed = makeRun({ result: 'failed' })
    const files =
      file === 'checks.json'
        ? [makeFile([makeScenario()], [makeRun(), changed])]
        : [makeFile([makeScenario()], [makeRun()]), makeFile([], [changed], file)]

    expect(issuesOf(...files)).toEqual([expect.stringContaining(`run "run-1" has different content in checks.json: runs[0]`)])
  })

  it('joins scenarios and runs that live in different files', () => {
    expect(issuesOf(makeFile([], [makeRun()], 'runs.json'), makeFile([makeScenario()]))).toEqual([])
  })
})

describe('findScenarioEdge', () => {
  const withEdges = (labels: string[]) =>
    makeDocument({ flows: [makeFlow({ edges: labels.map((label) => ({ from: 'card-a', to: 'card-b', label })) })] })

  it.each<[string[], object]>([
    [[], { status: 'missing' }],
    [['Next'], { status: 'linked', label: 'Next' }],
    [['Next', 'Skip'], { status: 'ambiguous', candidates: [{ label: 'Next' }, { label: 'Skip' }] }],
  ])('for edges %j answers %j', (labels, expected) => {
    expect(findScenarioEdge(makeScenario(), withEdges(labels))).toEqual(expected)
  })
})

describe('listCardChecks', () => {
  it('shows the current version with its latest run', () => {
    const runs = [makeRun({ id: 'late', ranAt: '2026-01-03T09:00:00Z', result: 'failed', actual: 'Nothing happened' }), makeRun()]

    expect(listCardChecks('card-a', { scenarios: [makeScenario()], runs }, doc)).toEqual([
      {
        id: 'go-next',
        version: 1,
        to: 'card-b',
        action: 'Press Next',
        expected: 'Card B opens',
        edge: { status: 'linked', label: 'Next' },
        verdict: 'failed',
        runId: 'late',
        ranAt: '2026-01-03T09:00:00Z',
        actual: 'Nothing happened',
      },
    ])
  })

  it('compares moments, not the text of ranAt', () => {
    const runs = [makeRun({ id: 'seoul', ranAt: '2026-01-02T10:00:00+09:00' }), makeRun({ id: 'utc', ranAt: '2026-01-02T02:00:00Z' })]

    expect(checkOf({ scenarios: [makeScenario()], runs }).runId).toBe('utc')
  })

  it('tells apart two runs within the same millisecond', () => {
    const runs = [
      makeRun({ id: 'later', ranAt: '2026-01-02T09:00:00.0009Z' }),
      makeRun({ id: 'earlier', ranAt: '2026-01-02T09:00:00.0001Z', result: 'failed' }),
    ]

    expect(checkOf({ scenarios: [makeScenario()], runs }).runId).toBe('later')
  })

  it.each<[string, ScenarioRun[], string]>([
    [
      'failed, then blocked, then passed',
      [makeRun({ id: 'a' }), makeRun({ id: 'b', result: 'blocked', reason: 'Down' }), makeRun({ id: 'c', result: 'failed' })],
      'c',
    ],
    ['blocked before passed', [makeRun({ id: 'a' }), makeRun({ id: 'b', result: 'blocked', reason: 'Down' })], 'b'],
    ['the smaller id for the same result', [makeRun({ id: 'b' }), makeRun({ id: 'a' })], 'a'],
    ['the same moment in two time zones', [makeRun({ id: 'a' }), makeRun({ id: 'b', ranAt: '2026-01-02T18:00:00+09:00', result: 'failed' })], 'b'],
  ])('breaks a tie the same way in any order: %s', (_name, runs, expected) => {
    const scenarios = [makeScenario()]

    expect(checkOf({ scenarios, runs }).runId).toBe(expected)
    expect(checkOf({ scenarios, runs: [...runs].reverse() }).runId).toBe(expected)
  })

  it('is unverified without a run of the current version and shows the last earlier run with what it was judged by', () => {
    const scenarios = [makeScenario({ version: 3, expected: 'Card B opens with a message' }), makeScenario(), makeScenario({ version: 2 })]
    const runs = [makeRun({ ranAt: '2026-01-01T09:00:00Z' }), makeRun({ id: 'run-2', scenarioVersion: 2, result: 'failed', ranAt: '2026-01-05T09:00:00Z' })]

    const check = checkOf({ scenarios, runs })

    expect(check).toMatchObject({ version: 3, verdict: 'unverified' })
    expect(check).not.toHaveProperty('actual')
    expect(check.earlierRun).toMatchObject({ id: 'run-2', scenarioVersion: 2, result: 'failed', action: 'Press Next', expected: 'Card B opens' })
  })

  it('tells where the earlier run started and ended when the scenario has moved', () => {
    const scenarios = [makeScenario(), makeScenario({ version: 2, to: 'card-a' })]

    expect(checkOf({ scenarios, runs: [makeRun()] })).toMatchObject({ to: 'card-a', earlierRun: { from: 'card-a', to: 'card-b' } })
  })

  it('does not mix in an earlier run once the current version has one', () => {
    const runs = [makeRun({ ranAt: '2026-02-01T09:00:00Z', result: 'failed' }), makeRun({ id: 'now', scenarioVersion: 2 })]

    const check = checkOf({ scenarios: [makeScenario(), makeScenario({ version: 2 })], runs })

    expect(check.verdict).toBe('passed')
    expect(check).not.toHaveProperty('earlierRun')
  })

  it('lists only scenarios whose current version starts from the card', () => {
    const scenarios = [makeScenario(), makeScenario({ version: 2, from: 'card-b' })]

    expect(listCardChecks('card-a', { scenarios, runs: [] }, doc)).toEqual([])
    expect(listCardChecks('card-b', { scenarios, runs: [] }, doc)).toMatchObject([{ version: 2, verdict: 'unverified' }])
  })
})

describe('summarizeCardChecks', () => {
  it('counts a run of an earlier version as no run', () => {
    const scenarios = [makeScenario({ version: 2 }), makeScenario(), makeScenario({ id: 'skip' })]
    const checks = listCardChecks('card-a', { scenarios, runs: [makeRun(), makeRun({ id: 'run-2', scenarioId: 'skip' })] }, doc)

    expect(summarizeCardChecks(checks)).toEqual({ scenarios: 2, withCurrentRun: 1, passed: 1, failed: 0, blocked: 0, unverified: 1, stale: 0, unknownFreshness: 0 })
  })

  it('counts stale runs beside the verdicts, not instead of them', () => {
    const checks = [
      { verdict: 'passed', freshness: { status: 'stale' } },
      { verdict: 'passed', freshness: { status: 'fresh' } },
      { verdict: 'failed', freshness: { status: 'unknown' } },
    ] as const

    expect(summarizeCardChecks(checks)).toMatchObject({ passed: 2, failed: 1, stale: 1, unknownFreshness: 1 })
  })
})
