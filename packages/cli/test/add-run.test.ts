import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { loadChecks, loadFeatureMap, type ChecksFile } from '@featuremap/schema'
import { describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'
import { makeGitWorkspace, makeIo, singleFileMap } from './git-workspace.js'

const CARDS = [
  { id: 'payment', title: 'Payment', agent: { codeRefs: ['src/pay.ts'] } },
  { id: 'receipt', title: 'Receipt', agent: { codeRefs: ['src/receipt.ts'] } },
]
const PAY = { id: 'pay', version: 2, from: 'payment', to: 'receipt', action: 'Press Pay', expected: 'The receipt opens' }
const EARLIER_RUN = { id: '2026-12-26-pay', scenarioId: 'pay', scenarioVersion: 1, ranAt: '2026-12-25T00:00:00Z', actual: 'It opened', result: 'passed' }
const CHECKS = { schemaVersion: 1, scenarios: [{ ...PAY, version: 1 }, PAY], runs: [EARLIER_RUN] }

const makeShop = () =>
  makeGitWorkspace({
    'featuremap.json': singleFileMap(CARDS),
    'checks.json': `${JSON.stringify(CHECKS, null, 4)}\n`,
    'src/pay.ts': 'pay',
    'src/receipt.ts': 'receipt',
  })

async function addRun(root: string, ...argv: string[]) {
  const { io, output } = makeIo(root)
  const code = await run(['add-run', 'featuremap.json', '--checks', 'checks.json', ...argv], io)
  return { code, ...output }
}

const readChecks = async (root: string, file = 'checks.json') => JSON.parse(await readFile(path.join(root, file), 'utf8')) as ChecksFile
const TRIED = ['--scenario', 'pay', '--result', 'passed', '--actual', 'The receipt opened']

describe('featuremap add-run', () => {
  it('adds a run of the current version with the full commit and keeps the earlier runs', async () => {
    const { root, git } = await makeShop()
    const commit = git('rev-parse', 'HEAD').trim()

    const result = await addRun(root, ...TRIED, '--environment', 'staging', '--build', '2.0')

    expect(result).toEqual({ code: 0, stdout: `✓ added run 2026-12-26-pay-2 to checks.json: passed, commit ${commit.slice(0, 7)}\n`, stderr: '' })
    expect((await readChecks(root)).runs).toEqual([
      EARLIER_RUN,
      {
        id: '2026-12-26-pay-2',
        scenarioId: 'pay',
        scenarioVersion: 2,
        ranAt: '2026-12-26T00:00:00.000Z',
        actual: 'The receipt opened',
        result: 'passed',
        environment: 'staging',
        build: '2.0',
        commit,
      },
    ])
    expect(await readFile(path.join(root, 'checks.json'), 'utf8')).toMatch(/^\{\n {4}"schemaVersion"[^]*\}\n$/)
  })

  it('names code that is not committed, but not the map, its images or the checks file', async () => {
    const { root, write } = await makeShop()
    await write('shots/payment-web.png', 'picture')
    await addRun(root, ...TRIED)
    expect((await addRun(root, ...TRIED)).stderr).toBe('')

    await write('src/pay.ts', 'new pay')
    const { code, stderr } = await addRun(root, ...TRIED)

    expect(code).toBe(0)
    expect(stderr).toMatch(/^! the code has changes that are not in commit [0-9a-f]{7}.*: src\/pay\.ts\n$/)
  })

  it('starts a checks file with a new scenario', async () => {
    const { root } = await makeShop()
    const argv = ['--scenario', 'back', '--from', 'receipt', '--action', 'Press Back', '--expected', 'Nothing is lost', '--result', 'failed', '--actual', 'It was empty']
    const { io } = makeIo(root)

    expect(await run(['add-run', 'featuremap.json', '--checks', 'notes/new.json', ...argv], io)).toBe(0)

    const { scenarios, runs } = await loadChecks(['notes/new.json'], await loadFeatureMap(path.join(root, 'featuremap.json')), root)
    expect(scenarios).toEqual([{ id: 'back', version: 1, from: 'receipt', to: 'receipt', action: 'Press Back', expected: 'Nothing is lost' }])
    expect(runs).toMatchObject([{ id: '2026-12-26-back', result: 'failed' }])
  })

  it.each([
    ['another result', ['--scenario', 'pay', '--result', 'ok', '--actual', 'x'], /--result must be passed, failed, blocked \(got "ok"\)/],
    ['blocked without a reason', ['--scenario', 'pay', '--result', 'blocked', '--actual', 'x'], /needs --reason/],
    ['no actual result', ['--scenario', 'pay', '--result', 'passed'], /--actual .* is missing/],
    ['an unknown scenario', ['--scenario', 'nope', '--result', 'passed', '--actual', 'x'], /no scenario "nope"/],
    [
      'an unknown card',
      ['--scenario', 'new', '--from', 'payment', '--to', 'nowhere', '--action', 'a', '--expected', 'b', '--result', 'passed', '--actual', 'x'],
      /no card "nowhere" on the map/,
    ],
    ['another description of a known scenario', [...TRIED, '--expected', 'Something else'], /scenario "pay" already exists.*version 3/],
    ['the id of an earlier run', [...TRIED, '--id', EARLIER_RUN.id], /already a run "2026-12-26-pay"/],
    ['an address as the environment', [...TRIED, '--environment', 'https://staging.example.com'], /environment.*not an address/],
  ])('refuses %s and writes nothing', async (_name, argv, message) => {
    const { root } = await makeShop()

    const result = await addRun(root, ...argv)

    expect(result).toMatchObject({ code: 1, stdout: '', stderr: expect.stringMatching(message) })
    expect(await readChecks(root)).toEqual(CHECKS)
  })

  it('refuses a scenario whose card left the map', async () => {
    const { root, write } = await makeShop()
    await write('featuremap.json', singleFileMap([CARDS[0]!]))

    expect(await addRun(root, ...TRIED)).toMatchObject({ code: 1, stderr: expect.stringContaining('card "receipt" does not exist') })
  })

  it('refuses to put the file among the versions of the map', async () => {
    const { root } = await makeShop()
    const { io, output } = makeIo(root)

    expect(await run(['add-run', 'featuremap.json', '--checks', 'versions/checks.json', ...TRIED], io)).toBe(1)
    expect(output.stderr).toContain('versions/')
  })

  it('takes the commit from --repo and says when there is none', async () => {
    const app = await makeShop()
    const folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-map-'))
    await writeFile(path.join(folder, 'featuremap.json'), singleFileMap(CARDS))
    await writeFile(path.join(folder, 'checks.json'), JSON.stringify(CHECKS))

    const without = await addRun(folder, ...TRIED)
    const withRepo = await addRun(folder, ...TRIED, '--repo', path.relative(folder, app.root))

    expect(without).toMatchObject({ code: 0, stderr: expect.stringContaining('--repo') })
    expect(withRepo).toMatchObject({ code: 0, stderr: '' })
    expect((await readChecks(folder)).runs.map(({ commit }) => commit)).toEqual([undefined, undefined, app.git('rev-parse', 'HEAD').trim()])
  })

  it('keeps every run when several are added at the same time', async () => {
    const { root } = await makeShop()

    await Promise.all(Array.from({ length: 5 }, () => addRun(root, ...TRIED)))

    expect(new Set((await readChecks(root)).runs.map(({ id }) => id)).size).toBe(6)
  })
})
