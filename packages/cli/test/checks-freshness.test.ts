import { execFileSync } from 'node:child_process'
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { run } from '../src/cli.js'
import { parseViewerChecksOptions } from '../src/checks.js'
import { startDevServer, type DevServer } from '../src/dev-server.js'
import { makeGitWorkspace, makeIo, singleFileMap, type GitWorkspace } from './git-workspace.js'

const CARDS = [
  { id: 'cart', title: 'Cart', agent: { codeRefs: ['src/cart.ts'] } },
  { id: 'pay', title: 'Pay', agent: { codeRefs: ['src/pay/'] } },
  { id: 'help', title: 'Help' },
  { id: 'gone', title: 'Gone', agent: { codeRefs: ['src/cart.ts', 'src/deleted-long-ago.ts'] } },
]
const FILES = {
  'featuremap.json': singleFileMap(CARDS),
  'src/cart.ts': 'cart',
  'src/pay/form.ts': 'form',
  'src/shared.css': 'shared',
}
const ABSENT_COMMIT = 'a'.repeat(40)

const makeShop = () => makeGitWorkspace(FILES)
const headOf = ({ git }: Pick<GitWorkspace, 'git'>) => git('rev-parse', 'HEAD').trim()

interface Recorded {
  from?: string
  to?: string
  result?: string
  commit?: string
}

async function record(folder: string, { from = 'cart', to = 'pay', result = 'passed', commit }: Recorded, name = 'checks.json') {
  const scenario = { id: 'order', version: 1, from, to, action: 'Press Order', expected: 'Pay opens' }
  const entry = {
    id: 'run-1',
    scenarioId: 'order',
    scenarioVersion: 1,
    ranAt: '2026-01-02T09:00:00Z',
    actual: 'Pay opened',
    result,
    ...(result === 'blocked' ? { reason: 'No network' } : {}),
    ...(commit ? { commit } : {}),
  }
  await writeFile(path.join(folder, name), JSON.stringify({ schemaVersion: 1, scenarios: [scenario], runs: [entry] }))
}

async function cli(cwd: string, ...argv: string[]) {
  const { output, io } = makeIo(cwd)
  const code = await run(argv, io)
  return { code, ...output }
}

async function freshnessIn(root: string, from = 'cart', ...options: string[]) {
  const { code, stdout, stderr } = await cli(root, 'query', path.join(root, 'featuremap.json'), '--card', from, '--checks', 'checks.json', ...options)
  expect({ code, stderr }).toEqual({ code: 0, stderr: '' })
  return JSON.parse(stdout).matches[0].checks[0]
}

describe('whether the code changed after a run', () => {
  it('is fresh while nothing changed', async () => {
    const shop = await makeShop()
    await record(shop.root, { commit: headOf(shop) })

    expect(await freshnessIn(shop.root)).toMatchObject({ verdict: 'passed', freshness: { status: 'fresh' } })
  })

  it.each([
    ['the card where it starts', 'src/cart.ts'],
    ['the card where it ends', 'src/pay/form.ts'],
  ])('is stale after a commit changed the code of %s', async (_name, file) => {
    const shop = await makeShop()
    const commit = headOf(shop)
    await shop.write(file, 'new')
    shop.save()
    await record(shop.root, { commit })

    expect(await freshnessIn(shop.root)).toMatchObject({ verdict: 'passed', freshness: { status: 'stale', files: [file] } })
  })

  it.each([
    ['an edit', (shop: GitWorkspace) => shop.write('src/cart.ts', 'not saved yet')],
    ['a new file', (shop: GitWorkspace) => shop.write('src/pay/new.ts', 'not added yet')],
    ['a deleted file', async (shop: GitWorkspace) => shop.git('rm', '--quiet', 'src/cart.ts')],
  ])('counts %s that is not committed', async (_name, change) => {
    const shop = await makeShop()
    await record(shop.root, { commit: headOf(shop) })
    await change(shop)

    expect((await freshnessIn(shop.root)).freshness.status).toBe('stale')
  })

  it('is fresh again when the change is taken back', async () => {
    const shop = await makeShop()
    const commit = headOf(shop)
    await shop.write('src/cart.ts', 'new')
    shop.save()
    await shop.write('src/cart.ts', 'cart')
    await record(shop.root, { commit })

    expect((await freshnessIn(shop.root)).freshness).toEqual({ status: 'fresh' })
  })

  it('compares with a commit of another branch directly', async () => {
    const shop = await makeShop()
    await shop.write('src/cart.ts', 'only on the feature branch')
    shop.save()
    const commit = headOf(shop)
    shop.git('switch', '--quiet', 'main')
    await record(shop.root, { commit })

    expect((await freshnessIn(shop.root)).freshness).toEqual({ status: 'stale', files: ['src/cart.ts'] })
  })

  it.each(['failed', 'blocked'])('keeps the verdict %s', async (result) => {
    const shop = await makeShop()
    await record(shop.root, { commit: headOf(shop), result })
    await shop.write('src/cart.ts', 'new')

    expect(await freshnessIn(shop.root)).toMatchObject({ verdict: result, freshness: { status: 'stale' } })
  })

  it('is not changed by unrelated code, the map or the checks file inside a linked folder', async () => {
    const cards = [{ id: 'cart', title: 'Cart', agent: { codeRefs: ['src'] } }]
    const shop = await makeGitWorkspace({ 'src/map/featuremap.json': singleFileMap(cards), 'src/cart.ts': 'cart', 'src/map/checks.json': '{}' })
    const folder = path.join(shop.root, 'src/map')
    await record(folder, { to: 'cart', commit: headOf(shop) })
    await shop.write('docs/a.md', 'unrelated')

    expect((await freshnessIn(folder)).freshness).toEqual({ status: 'fresh' })
  })

  it('has no freshness without a run of the current version', async () => {
    const shop = await makeShop()
    const scenarios = [{ id: 'order', version: 1, from: 'cart', to: 'pay', action: 'Press Order', expected: 'Pay opens' }]
    await writeFile(path.join(shop.root, 'checks.json'), JSON.stringify({ schemaVersion: 1, scenarios, runs: [] }))

    expect(await freshnessIn(shop.root)).not.toHaveProperty('freshness')
  })
})

describe('the rules of affected', () => {
  it('leaves out files named by --ignore', async () => {
    const shop = await makeShop()
    await record(shop.root, { commit: headOf(shop) })
    await shop.write('src/pay/form.test.ts', 'test')

    expect((await freshnessIn(shop.root)).freshness.status).toBe('stale')
    expect((await freshnessIn(shop.root, 'cart', '--ignore', '**/*.test.ts')).freshness.status).toBe('fresh')
  })

  it('counts files named by --shared', async () => {
    const shop = await makeShop()
    await record(shop.root, { commit: headOf(shop) })
    await shop.write('src/shared.css', 'new')

    expect((await freshnessIn(shop.root)).freshness.status).toBe('fresh')
    expect((await freshnessIn(shop.root, 'cart', '--shared', 'src/*.css')).freshness).toEqual({ status: 'stale', files: ['src/shared.css'] })
  })

  it('reads ignore and shared from the capture config', async () => {
    const shop = await makeShop()
    await writeFile(path.join(shop.root, 'featuremap.capture.mjs'), `export default { affected: { shared: [{ files: ['src/shared.css'] }] } }`)
    await record(shop.root, { commit: headOf(shop) })
    await shop.write('src/shared.css', 'new')

    expect((await freshnessIn(shop.root)).freshness).toEqual({ status: 'stale', files: ['src/shared.css'] })
  })

  it('looks for the code in --repo', async () => {
    const shop = await makeShop()
    const folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-map-'))
    await writeFile(path.join(folder, 'featuremap.json'), singleFileMap(CARDS))
    await record(folder, { commit: headOf(shop) })
    await shop.write('src/cart.ts', 'new')

    expect((await freshnessIn(folder, 'cart', '--repo', shop.root)).freshness).toEqual({ status: 'stale', files: ['src/cart.ts'] })
    expect((await freshnessIn(folder)).freshness).toEqual({ status: 'unknown', reason: 'no-repository' })
  })
})

describe('a run whose freshness cannot be told', () => {
  it.each<[string, Recorded, object]>([
    ['the run has no commit', {}, { reason: 'no-commit' }],
    ['the commit is not there', { commit: ABSENT_COMMIT }, { reason: 'commit-not-found' }],
    ['the first card has no codeRefs', { from: 'help', to: 'cart', commit: 'HEAD' }, { reason: 'no-code-refs', cards: ['help'] }],
    ['the last card has no codeRefs', { to: 'help', commit: 'HEAD' }, { reason: 'no-code-refs', cards: ['help'] }],
    ['one codeRef matches no file', { to: 'gone', commit: 'HEAD' }, { reason: 'unmatched-code-refs', cards: ['gone'] }],
  ])('gives the reason: %s', async (_name, recorded, expected) => {
    const shop = await makeShop()
    await record(shop.root, { ...recorded, ...(recorded.commit === 'HEAD' ? { commit: headOf(shop) } : {}) })

    expect((await freshnessIn(shop.root, recorded.from)).freshness).toEqual({ status: 'unknown', ...expected })
  })

  it('is stale rather than unknown when the other card changed', async () => {
    const shop = await makeShop()
    await record(shop.root, { to: 'help', commit: headOf(shop) })
    await shop.write('src/cart.ts', 'new')

    expect((await freshnessIn(shop.root)).freshness).toEqual({ status: 'stale', files: ['src/cart.ts'] })
  })

  it('gives the reason in a shallow clone', async () => {
    const shop = await makeShop()
    const commit = headOf(shop)
    await shop.write('docs/a.md', 'later')
    shop.save()
    const clone = path.join(await mkdtemp(path.join(os.tmpdir(), 'featuremap-clone-')), 'shop')
    execFileSync('git', ['clone', '--quiet', '--depth', '1', pathToFileURL(shop.root).href, clone], { stdio: 'pipe' })
    await record(clone, { commit })

    expect((await freshnessIn(clone)).freshness).toEqual({ status: 'unknown', reason: 'commit-not-found' })
  })
})

describe('what validate and query print', () => {
  async function makeStaleShop(result = 'passed') {
    const shop = await makeShop()
    await record(shop.root, { commit: headOf(shop), result })
    await shop.write('src/cart.ts', 'new')
    return shop
  }

  it('warns about a stale run and still passes', async () => {
    const { root } = await makeStaleShop()

    const text = await cli(root, 'validate', path.join(root, 'featuremap.json'), '--checks', 'checks.json')
    const json = await cli(root, 'validate', path.join(root, 'featuremap.json'), '--checks', 'checks.json', '--json')

    expect(text.code).toBe(0)
    expect(text.stderr).toContain('! stale: the code changed after the run, so the result may no longer hold:\n    order (passed): src/cart.ts\n')
    expect(json.code).toBe(0)
    expect(JSON.parse(json.stdout).checks).toMatchObject({ staleScenarios: [{ scenario: 'order', verdict: 'passed', files: ['src/cart.ts'] }], unknownFreshness: [] })
  })

  it('says why it cannot tell', async () => {
    const { root } = await makeShop()
    await record(root, {})

    const text = await cli(root, 'validate', path.join(root, 'featuremap.json'), '--checks', 'checks.json')

    expect(text.code).toBe(0)
    expect(text.stderr).toContain('! cannot tell whether the code changed after the run:\n    the run has no commit: order\n')
  })

  it('says that --repo may be missing and that a shared pattern matches nothing', async () => {
    const shop = await makeGitWorkspace({ 'featuremap.json': singleFileMap(CARDS) })
    await record(shop.root, { commit: headOf(shop) })

    const { stderr } = await cli(shop.root, 'validate', path.join(shop.root, 'featuremap.json'), '--checks', 'checks.json', '--shared', 'styles/**')

    expect(stderr).toContain('these shared patterns match no file:\n    styles/**\n')
    expect(stderr).toContain('pass --repo <folder>')
  })

  it.each(['validate', 'query', 'build'])('%s warns when a --shared pattern matches no file', async (command) => {
    const shop = await makeShop()
    await record(shop.root, { commit: headOf(shop) })
    await shop.write('src/shared.css', 'new')

    const { code, stderr } = await cli(shop.root, command, path.join(shop.root, 'featuremap.json'), '--checks', 'checks.json', '--shared', 'src/sharde.css')

    expect({ code, stderr }).toEqual({ code: 0, stderr: expect.stringContaining('src/sharde.css') })
  })

  it.each(['passed', 'failed'])('puts the stale mark beside %s in Markdown', async (result) => {
    const { root } = await makeStaleShop(result)

    const { stdout } = await cli(root, 'query', path.join(root, 'featuremap.json'), '--card', 'cart', '--checks', 'checks.json', '--format', 'md')

    expect(stdout).toContain('runs that are stale because the code changed after them: 1\n')
    expect(stdout).toContain(`- **${result}** \`order\``)
    expect(stdout).toContain('  - **stale**, the code changed after this run: src/cart.ts\n')
  })

  it.each([
    ['query', '--repo', '.'],
    ['query', '--ignore', 'a'],
    ['build', '--shared', 'a'],
    ['validate', '--config', 'a'],
  ])('%s refuses %s without --checks', async (command, option, value) => {
    const { root } = await makeShop()

    expect(await cli(root, command, path.join(root, 'featuremap.json'), option, value)).toMatchObject({ code: 1, stderr: expect.stringContaining('needs --checks') })
  })
})

describe('build --checks', () => {
  const bundleIn = async (out: string) => JSON.parse(await readFile(path.join(out, 'featuremap-bundle.json'), 'utf8'))

  it('gives the page the results and the first files only', async () => {
    const shop = await makeShop()
    const commit = headOf(shop)
    await record(shop.root, { commit })
    for (const name of ['1', '2', '3', '4', '5', '6']) await shop.write(`src/pay/${name}.ts`, 'new')
    const out = path.join(await mkdtemp(path.join(os.tmpdir(), 'featuremap-out-')), 'dist')

    const { code } = await cli(shop.root, 'build', path.join(shop.root, 'featuremap.json'), '-o', out, '--checks', 'checks.json')

    const { checks } = await bundleIn(out)
    expect(code).toBe(0)
    expect(checks).toEqual({
      cart: [
        {
          id: 'order',
          version: 1,
          to: 'pay',
          action: 'Press Order',
          expected: 'Pay opens',
          verdict: 'passed',
          ranAt: '2026-01-02T09:00:00Z',
          actual: 'Pay opened',
          freshness: { status: 'stale', files: ['1', '2', '3', '4', '5'].map((name) => `src/pay/${name}.ts`), fileCount: 6 },
        },
      ],
    })
    expect(JSON.stringify(checks)).not.toMatch(new RegExp(`run-1|${commit}`))
  })

  it.each(['build', 'dev'])('%s refuses --reader together with --checks before it writes anything', async (command) => {
    const { root } = await makeShop()
    await record(root, {})

    const result = await cli(root, command, path.join(root, 'featuremap.json'), '--reader', '--checks', 'checks.json')

    expect(result).toMatchObject({ code: 1, stderr: expect.stringContaining('--checks does not work with --reader') })
    expect(await readdir(root)).not.toContain('featuremap-dist')
  })
})

describe('dev --checks', () => {
  let server: DevServer | undefined
  afterEach(async () => {
    await server?.close()
    server = undefined
  })

  async function serveChecks(shop: GitWorkspace, shared: string[] = []) {
    const target = path.join(shop.root, 'featuremap.json')
    await record(shop.root, { commit: headOf(shop) })
    const values = { reader: false, checks: ['checks.json'], ignore: [], shared }
    const checks = await parseViewerChecksOptions(values, target, { command: 'dev', cwd: shop.root })
    const warnings: string[] = []
    server = await startDevServer({ target, port: 0, portExplicit: true, host: '127.0.0.1', checks, onChecksWarning: (text) => warnings.push(text) })
    const { url } = server
    const readData = async () => (await fetch(`${url}/__featuremap/data.json`)).json()
    return { readData, warnings }
  }

  it('looks at the code again each time the page asks for the data', async () => {
    const shop = await makeShop()
    const { readData } = await serveChecks(shop)
    const freshness = async () => (await readData()).checks.cart[0].freshness.status

    const before = await freshness()
    await shop.write('src/cart.ts', 'new')

    expect([before, await freshness()]).toEqual(['fresh', 'stale'])
  })

  it('reports the problem instead of an earlier answer when it cannot look again', async () => {
    const shop = await makeShop()
    const { readData } = await serveChecks(shop)

    await writeFile(path.join(shop.root, 'checks.json'), '{')

    expect(await readData()).toMatchObject({ ok: false, issues: [{ file: expect.stringContaining('checks.json') }] })
  })

  it('warns once about a --shared pattern that matches no file', async () => {
    const { readData, warnings } = await serveChecks(await makeShop(), ['src/sharde.css'])

    await readData()
    await readData()

    expect(warnings).toEqual([expect.stringContaining('src/sharde.css')])
  })
})
