import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'
import { makeIo } from './git-workspace.js'

const example = fileURLToPath(new URL('../../../examples/multi-file', import.meta.url))
const MARKER = 'only-in-the-checks-file'

const pay = { id: 'pay', version: 1, from: 'payment', to: 'order-complete', given: 'A card is saved', action: 'Press Pay', expected: 'The receipt opens' }
const leave = { id: 'leave', version: 2, from: 'payment', to: 'cart', action: 'Press Back', expected: 'The cart keeps its items' }
const NO_REPOSITORY = '! cannot tell whether the code changed after the run:\n    the map is not in a Git repository, or Git cannot open it: pay\n'
const payRun = {
  id: 'run-1',
  scenarioId: 'pay',
  scenarioVersion: 1,
  ranAt: '2026-01-02T09:00:00Z',
  actual: MARKER,
  result: 'failed',
  environment: 'staging',
  build: '12',
}

let map: string

beforeEach(async () => {
  map = await mkdtemp(path.join(os.tmpdir(), 'featuremap-checks-'))
  await cp(example, map, { recursive: true })
  await rm(path.join(map, 'locales'), { recursive: true })
})

async function cli(...argv: string[]) {
  const { output, io } = makeIo(map)
  const code = await run(argv, io)
  return { code, ...output }
}

async function writeChecks(scenarios: object[], runs: object[] = [], name = 'checks.json') {
  await writeFile(path.join(map, name), JSON.stringify({ schemaVersion: 1, scenarios, runs }))
  return name
}

async function readAllText(folder: string): Promise<string> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name))
  return [...files, ...(await Promise.all(files.map((file) => readFile(file, 'utf8'))))].join('\n')
}

describe('a checks file inside the map folder', () => {
  it('changes nothing until --checks names it', async () => {
    const commands = [['validate', map], ['validate', map, '--json'], ['query', map, '--card', 'payment'], ['query', map, '--format', 'md']]
    const before = await Promise.all(commands.map((argv) => cli(...argv)))

    await writeChecks([{ ...pay, from: 'gone' }], [payRun])

    expect(await Promise.all(commands.map((argv) => cli(...argv)))).toEqual(before)
    expect(before.map(({ code }) => code)).toEqual([0, 0, 0, 0])
  })

  it.each([[[]], [['--reader']]])('stays out of the page that build %j makes', async (options) => {
    const name = await writeChecks([pay], [payRun])
    const out = path.join(await mkdtemp(path.join(os.tmpdir(), 'featuremap-checks-out-')), 'dist')

    const result = await cli('build', map, '--out', out, ...options)

    const published = await readAllText(out)
    expect(result.code).toBe(0)
    expect(published).toContain('featuremap-bundle.json')
    expect(published).not.toContain(name)
    expect(published).not.toContain(MARKER)
  })

  it('leaves nothing on the reader page, also when the folder held a page with checks', async () => {
    const secret = (field: string) => `${MARKER}-${field}`
    const marked = { action: secret('action'), expected: secret('expected'), given: secret('given') }
    const run = { ...payRun, id: secret('run'), reason: secret('reason'), environment: secret('environment'), build: secret('build') }
    const scenarios = [{ ...pay, ...marked, version: 1 }, { ...pay, ...marked, version: 2 }, { ...leave, ...marked, id: secret('scenario') }]
    const name = await writeChecks(scenarios, [run, { ...run, id: secret('other'), scenarioId: secret('scenario'), scenarioVersion: 2 }])
    const out = path.join(await mkdtemp(path.join(os.tmpdir(), 'featuremap-checks-out-')), 'dist')

    const team = await cli('build', map, '--out', out, '--checks', name)
    const teamPage = await readAllText(out)
    const reader = await cli('build', map, '--out', out, '--reader')
    const readerPage = await readAllText(out)

    expect([team.code, reader.code]).toEqual([0, 0])
    for (const field of ['action', 'expected', 'given', 'reason', 'environment', 'build', 'scenario']) expect(teamPage).toContain(secret(field))
    expect(readerPage).toContain('featuremap-bundle.json')
    expect(readerPage).not.toContain(MARKER)
    expect(readerPage).not.toContain(name)
    expect(JSON.parse(await readFile(path.join(out, 'featuremap-bundle.json'), 'utf8'))).not.toHaveProperty('checks')
  })
})

describe('validate --checks', () => {
  it('only adds to the output', async () => {
    const plain = await cli('validate', map)
    const plainJson = await cli('validate', map, '--json')
    const name = await writeChecks([pay], [payRun])

    const text = await cli('validate', map, '--checks', name)
    const { checks, ...rest } = JSON.parse((await cli('validate', map, '--checks', name, '--json')).stdout)

    expect(text).toEqual({ ...plain, stdout: `${plain.stdout}checks: 1 scenario, 1 run\n`, stderr: `${plain.stderr}${NO_REPOSITORY}` })
    expect(`${JSON.stringify(rest, null, 2)}\n`).toBe(plainJson.stdout)
    expect(checks).toEqual({
      scenarios: 1,
      runs: 1,
      unlinkedScenarios: [],
      staleScenarios: [],
      unknownFreshness: [{ scenario: 'pay', reason: 'no-repository' }],
      staleSharedFiles: [],
    })
  })

  it('warns about a scenario without exactly one edge and still passes', async () => {
    const flowFile = path.join(map, 'flows/03-checkout.json')
    const flow = JSON.parse(await readFile(flowFile, 'utf8'))
    const edges = [...flow.edges, { from: 'payment', to: 'order-complete', label: 'Pay later' }]
    await writeFile(flowFile, JSON.stringify({ ...flow, edges }))
    const name = await writeChecks([pay, { ...leave, to: 'login-form' }, { ...leave, id: 'stay', to: 'payment' }])

    const result = await cli('validate', map, '--checks', name)

    expect(result.code).toBe(0)
    expect(result.stderr).toMatch(
      /^! these scenarios do not point to exactly one edge of the map:\n {4}pay: payment -> order-complete, 2 edges: .*"Pay later"\n {4}leave: payment -> login-form, no edge\n$/,
    )
  })

  it('reads several files as one and names the file of each issue', async () => {
    const definitions = await writeChecks([pay], [], 'scenarios.json')
    const good = await writeChecks([], [payRun], 'monday.json')
    const conflict = await writeChecks([], [{ ...payRun, result: 'passed' }], 'tuesday.json')

    const merged = await cli('validate', map, '--checks', good, '--checks', definitions, '--checks', good)
    const failed = await cli('validate', map, '--checks', definitions, '--checks', good, '--checks', conflict, '--json')

    expect(merged).toMatchObject({ code: 0, stdout: expect.stringContaining('checks: 1 scenario, 1 run\n') })
    expect(failed.code).toBe(1)
    expect(JSON.parse(failed.stdout)).toMatchObject({ valid: false, issues: [{ file: 'tuesday.json', path: 'runs[0]' }] })
  })

  it.each([
    ['missing.json', null, 'missing.json — file not found or unreadable'],
    ['broken.json', '{', 'broken.json — invalid JSON'],
    ['typo.json', '{"schemaVersion":1,"scenarios":[],"runs":[],"run":[]}', 'typo.json — Unrecognized key'],
  ])('fails for %s', async (name, content, message) => {
    if (content !== null) await writeFile(path.join(map, name), content)

    expect(await cli('validate', map, '--checks', name)).toMatchObject({ code: 1, stderr: expect.stringContaining(message) })
  })
})

describe('query --checks', () => {
  it('only adds keys to the JSON', async () => {
    const plain = JSON.parse((await cli('query', map, '--card', 'payment')).stdout)
    const name = await writeChecks([pay, { ...leave, version: 1 }, leave], [payRun])

    const { checks: summary, matches, ...rest } = JSON.parse((await cli('query', map, '--card', 'payment', '--checks', name)).stdout)
    const [{ checks, ...card }] = matches

    expect({ ...rest, matches: [card] }).toEqual(plain)
    expect(summary).toEqual({ scenarios: 2, withCurrentRun: 1, passed: 0, failed: 1, blocked: 0, unverified: 1, stale: 0, unknownFreshness: 1 })
    expect(checks).toMatchObject([
      { id: 'pay', action: 'Press Pay', expected: 'The receipt opens', actual: MARKER, verdict: 'failed', ranAt: payRun.ranAt },
      { id: 'leave', version: 2, verdict: 'unverified' },
    ])
  })

  it('shows the results in Markdown, with the earlier result apart', async () => {
    const name = await writeChecks(
      [pay, { ...leave, version: 1, expected: 'The cart opens' }, leave],
      [payRun, { ...payRun, id: 'run-0', scenarioId: 'leave', result: 'blocked', reason: 'No network', actual: 'Nothing' }],
    )

    const { stdout } = await cli('query', map, '--card', 'payment', '--checks', name, '--format', 'md')

    expect(stdout).toContain('\nscenarios with a run of their current version: 1/2 (0 passed, 1 failed, 0 blocked)\n')
    expect(stdout).toContain(
      [
        '- **failed** `pay` (version 1) → order-complete: Press Pay',
        '  - given: A card is saved',
        '  - expected: The receipt opens',
        `  - actual: ${MARKER}`,
        '  - ran at: 2026-01-02T09:00:00Z (staging, build 12)',
        '  - cannot tell whether the code changed after this run: the map is not in a Git repository, or Git cannot open it',
      ].join('\n'),
    )
    expect(stdout).toContain(
      [
        '  - earlier version 1: blocked at 2026-01-02T09:00:00Z (staging, build 12)',
        '  - earlier action: payment → cart: Press Back',
        '  - earlier expected: The cart opens',
        '  - earlier actual: Nothing',
        '  - earlier reason: No network',
      ].join('\n'),
    )
  })

  it('keeps scenarios without exactly one edge and names the candidates', async () => {
    const flowFile = path.join(map, 'flows/03-checkout.json')
    const flow = JSON.parse(await readFile(flowFile, 'utf8'))
    await writeFile(flowFile, JSON.stringify({ ...flow, edges: [...flow.edges, { from: 'payment', to: 'order-complete', surface: 'both' }] }))
    const name = await writeChecks([pay, leave], [payRun])

    const { stdout } = await cli('query', map, '--card', 'payment', '--checks', name, '--format', 'md')

    expect(stdout).toContain('  - edge: one of "Payment succeeded", (no label) (both)\n')
    expect(stdout).toContain('  - edge: none on the map\n')
  })

  it('gives no result counts when nothing was run', async () => {
    const name = await writeChecks([pay])

    const { stdout } = await cli('query', map, '--card', 'payment', '--checks', name, '--format', 'md')

    expect(stdout).toContain('\nscenarios with a run of their current version: 0/1\n')
  })

  it('counts a card that a story repeats once', async () => {
    const name = await writeChecks([pay], [payRun])
    const story = { id: 'twice', title: 'Twice', steps: [{ card: 'payment' }, { card: 'payment' }] }
    await mkdir(path.join(map, 'stories'))
    await writeFile(path.join(map, 'stories/twice.json'), JSON.stringify(story))

    const result = JSON.parse((await cli('query', map, '--story', 'twice', '--checks', name)).stdout)

    expect(result).toMatchObject({ total: 2, checks: { scenarios: 1, withCurrentRun: 1 } })
  })

  it('fails when the checks do not fit the map', async () => {
    const name = await writeChecks([{ ...pay, to: 'gone' }])

    expect(await cli('query', map, '--card', 'payment', '--checks', name)).toMatchObject({
      code: 1,
      stdout: '',
      stderr: expect.stringContaining('checks.json: scenarios[0].to — card "gone" does not exist'),
    })
  })
})
