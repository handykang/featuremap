import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { loadFeatureMap } from '@featuremap/schema'
import { run } from '../src/cli.js'
import { makeGitWorkspace, singleFileMap } from './git-workspace.js'

const examplesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../examples')
const FIXED_NOW = new Date('2026-12-21T09:00:00Z')

interface Captured {
  code: number
  stdout: string
  stderr: string
}

async function cli(...argv: string[]): Promise<Captured> {
  let stdout = ''
  let stderr = ''
  const code = await run(argv, {
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
    now: () => FIXED_NOW,
    cwd: process.cwd(),
  })
  return { code, stdout, stderr }
}

async function copyExample(name: string): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-cli-'))
  await cp(path.join(examplesDir, name), root, { recursive: true })
  return root
}

let multi: string
let single: string

beforeEach(async () => {
  multi = await copyExample('multi-file')
  single = await copyExample('single-file')
})

describe('validate --repo', () => {
  const makeMap = async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-cli-'))
    const cards = [{ id: 'cart', title: 'Cart', agent: { codeRefs: ['src/cart.ts', 'src/gone.ts', 'src/new.ts'] } }]
    await writeFile(path.join(root, 'featuremap.json'), singleFileMap(cards))
    return path.join(root, 'featuremap.json')
  }

  it('warns about codeRefs that match no file and still passes', async () => {
    const map = await makeMap()
    const app = await makeGitWorkspace({ 'src/cart.ts': 'cart', 'src/gone.ts': 'gone' })
    await app.write('src/new.ts', 'not added to Git yet')
    await rm(path.join(app.root, 'src/gone.ts'))

    const text = await cli('validate', map, '--repo', app.root)
    const json = await cli('validate', map, '--repo', app.root, '--json')

    expect(text).toMatchObject({ code: 0, stdout: expect.stringContaining('✓ valid') })
    expect(text.stderr).toBe('! these codeRefs match no file in the repository:\n    cart: src/gone.ts\n')
    expect(json).toMatchObject({ code: 0, stderr: '' })
    expect(JSON.parse(json.stdout)).toMatchObject({ valid: true, staleCodeRefs: [{ card: 'cart', codeRef: 'src/gone.ts' }] })
  })

  it('needs no Git and says nothing about codeRefs without --repo', async () => {
    const map = await makeMap()

    expect(await cli('validate', map)).toMatchObject({ code: 0, stderr: '' })
    expect(JSON.parse((await cli('validate', map, '--json')).stdout)).not.toHaveProperty('staleCodeRefs')
  })

  it('fails when --repo is no folder', async () => {
    expect(await cli('validate', await makeMap(), '--repo', '/nope')).toMatchObject({
      code: 1,
      stderr: expect.stringContaining('--repo is not a folder'),
    })
  })
})

describe('validate --coverage with coverage.screens', () => {
  const cards = [
    { id: 'home', title: 'Home', agent: { codeRefs: ['src/pages/home.tsx:3'] } },
    { id: 'orders', title: 'Orders', agent: { codeRefs: ['src/pages/orders/'] } },
  ]
  const makeShop = (coverage: object | undefined, extra = '') =>
    makeGitWorkspace({
      'map/featuremap.json': singleFileMap(cards),
      'map/featuremap.capture.mjs': `${extra}\nexport default ${JSON.stringify({ coverage })}`,
      'src/pages/home.tsx': 'home',
      'src/pages/home.test.tsx': 'test',
      'src/pages/orders/[id].tsx': 'order',
      'src/pages/help.tsx': 'help',
      'src/button.tsx': 'button',
    })
  const SCREENS = { screens: ['src/pages/**/*.tsx', 'src/views/*.vue'], ignore: ['**/*.test.tsx'] }

  it('lists the screen files that no card names, new files included', async () => {
    const { root, write } = await makeShop(SCREENS)
    await write('src/pages/new.tsx', 'not added to Git yet')
    const map = path.join(root, 'map/featuremap.json')

    const text = await cli('validate', map, '--coverage')
    const json = await cli('validate', map, '--coverage', '--json')

    expect(text).toMatchObject({ code: 0, stderr: '' })
    expect(text.stdout).toContain(
      [
        'screen files: 2/4 named by the codeRefs of a card',
        'screen files that no card names: 2',
        '  src/pages/help.tsx',
        '  src/pages/new.tsx',
        '! these coverage.screens patterns match no file: src/views/*.vue\n',
      ].join('\n'),
    )
    expect(JSON.parse(json.stdout).coverage.screenFiles).toEqual({
      total: 4,
      unlisted: ['src/pages/help.tsx', 'src/pages/new.tsx'],
      unmatchedPatterns: ['src/views/*.vue'],
    })
  })

  it('reads the code from --repo and the settings from --config', async () => {
    const { root } = await makeShop(SCREENS)
    const own = await makeGitWorkspace({ 'featuremap.json': singleFileMap(cards) })

    const config = path.join(root, 'map/featuremap.capture.mjs')
    const { stdout } = await cli('validate', path.join(own.root, 'featuremap.json'), '--coverage', '--repo', root, '--config', config)

    expect(stdout).toContain('screen files: 2/3 named')
  })

  it('says nothing about screen files when the config does not name them', async () => {
    const { root } = await makeShop(undefined)

    const { stdout, stderr } = await cli('validate', path.join(root, 'map/featuremap.json'), '--coverage')

    expect(stdout + stderr).not.toContain('screen files')
  })

  it('still measures the images when the config cannot be read, and says so', async () => {
    const { root } = await makeShop(SCREENS, `import 'a-package-that-is-not-installed'`)
    const map = path.join(root, 'map/featuremap.json')

    expect(await cli('validate', map, '--coverage')).toMatchObject({
      code: 0,
      stdout: expect.stringContaining('screens: 0/2'),
      stderr: expect.stringMatching(/did not look for screens without a card.*a-package-that-is-not-installed/),
    })
    await expect(cli('validate', map, '--coverage', '--config', path.join(root, 'map/featuremap.capture.mjs'))).rejects.toThrow()
  })
})

describe('validate', () => {
  it('passes for both bundled examples', async () => {
    expect((await cli('validate', path.join(examplesDir, 'multi-file'))).code).toBe(0)
    const result = await cli('validate', path.join(examplesDir, 'single-file/featuremap.json'))
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('4 flows, 9 cards')
  })

  it('prints machine-readable output with --json', async () => {
    const result = await cli('validate', multi, '--json')
    expect(JSON.parse(result.stdout)).toMatchObject({ valid: true, summary: { flows: 4, versions: 3 } })
  })

  it('only adds to the output with --coverage', async () => {
    const plain = await cli('validate', multi)
    const plainJson = await cli('validate', multi, '--json')
    const text = await cli('validate', multi, '--coverage')
    const json = await cli('validate', multi, '--coverage', '--json')

    const { coverage, ...rest } = JSON.parse(json.stdout)
    expect(text).toMatchObject({ code: 0, stdout: expect.stringMatching(/^✓ valid.*\n(translations .*\n)+screens: /), stderr: '' })
    expect(text.stdout.startsWith(plain.stdout)).toBe(true)
    expect(`${JSON.stringify(rest, null, 2)}\n`).toBe(plainJson.stdout)
    expect(coverage.cards).toMatchObject({ total: 9 })
  })

  it('exits 1 and lists every issue when validation fails', async () => {
    const broken = await mkdtemp(path.join(os.tmpdir(), 'featuremap-cli-'))
    const { writeFile } = await import('node:fs/promises')
    const raw = JSON.parse(await readFile(path.join(single, 'featuremap.json'), 'utf8'))
    raw.flows[0].cards[0].conditions.who = ['ghost']
    raw.flows[0].edges.push({ from: 'login-form', to: 'nowhere' })
    await writeFile(path.join(broken, 'featuremap.json'), JSON.stringify(raw))

    const text = await cli('validate', path.join(broken, 'featuremap.json'))
    expect(text.code).toBe(1)
    expect(text.stderr).toContain('2 issues found')
    expect(text.stderr).toContain('audience "ghost"')

    const json = await cli('validate', path.join(broken, 'featuremap.json'), '--json')
    expect(json.code).toBe(1)
    expect(JSON.parse(json.stdout).issues).toHaveLength(2)
  })

  it('exits 1 with a usage message when the path is missing', async () => {
    const result = await cli('validate')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('missing <path>')
  })
})

describe('snapshot', () => {
  it('writes versions/<v>.json, bumps currentVersion, appends versions[] and reloads cleanly (multi-file)', async () => {
    const result = await cli('snapshot', multi, '--version', '1.2.0', '--title', 'Order confirmation', '--summary', 'Ships order complete')
    expect(result.code).toBe(0)

    const doc = await loadFeatureMap(multi)
    const entry = doc.versions.find((candidate) => candidate.version === '1.2.0')
    expect(entry).toMatchObject({
      version: '1.2.0',
      releasedAt: '2026-12-21',
      title: 'Order confirmation',
      summary: 'Ships order complete',
    })
    expect(typeof entry?.snapshot).toBe('object')
    expect(doc.meta.currentVersion).toBe('1.2.0')
    expect(doc.versions.filter((candidate) => candidate.version === '1.2.0')).toHaveLength(1)
    expect(doc.versions.map((candidate) => candidate.version)).toEqual(['1.0.0', '1.1.0', '1.2.0'])

    const raw = JSON.parse(await readFile(path.join(multi, 'featuremap.config.json'), 'utf8'))
    expect(raw.versions.at(-1).snapshot).toBe('versions/1.2.0.json')
    expect(raw.flows).toBeUndefined()
  })

  it('snapshot of the current state diffs empty against current', async () => {
    await cli('snapshot', multi, '--version', '1.2.0')
    const diff = await cli('diff', multi, '--from', '1.2.0', '--to', 'current', '--format', 'json')
    expect(JSON.parse(diff.stdout).flows).toEqual([])
  })

  it('adds a new version entry after the existing ones when the version is not listed yet', async () => {
    await cli('snapshot', multi, '--version', '1.3.0', '--released-at', '2027-01-05')
    const doc = await loadFeatureMap(multi)
    expect(doc.versions.map((candidate) => candidate.version)).toEqual(['1.0.0', '1.1.0', '1.2.0', '1.3.0'])
    expect(doc.versions.at(-1)?.releasedAt).toBe('2027-01-05')
  })

  it('works on a single JSON file and keeps its flows', async () => {
    const file = path.join(single, 'featuremap.json')
    const before = await loadFeatureMap(file)
    const result = await cli('snapshot', file, '--version', '1.3.0')
    expect(result.code).toBe(0)

    const doc = await loadFeatureMap(file)
    expect(doc.meta.currentVersion).toBe('1.3.0')
    expect(doc.flows).toEqual(before.flows)
    const snapshot = doc.versions.find((entry) => entry.version === '1.3.0')?.snapshot
    expect(snapshot && typeof snapshot === 'object' ? snapshot.flows : null).toEqual(before.flows)
  })

  it('refuses to overwrite an existing version without --force', async () => {
    const result = await cli('snapshot', multi, '--version', '1.1.0')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('already exists')
    expect((await cli('snapshot', multi, '--version', '1.1.0', '--force')).code).toBe(0)
  })

  it('requires --version and rejects unsafe labels', async () => {
    expect((await cli('snapshot', multi)).stderr).toContain('--version <v> is required')
    expect((await cli('snapshot', multi, '--version', '../evil')).code).toBe(1)
    expect((await cli('snapshot', multi, '--version', 'current')).code).toBe(1)
  })
})

describe('diff', () => {
  it('prints a Markdown report between two snapshot versions', async () => {
    const result = await cli('diff', multi, '--from', '1.0.0', '--to', '1.1.0')
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('# featuremap diff: 1.0.0 → 1.1.0')
    expect(result.stdout).toContain('**added** `login-social` Social login')
    expect(result.stdout).toContain('`why`: _(none)_ → "Completes the purchase and creates the order."')
  })

  it('compares a snapshot with current and reports 5W1H, views and lifecycle changes as JSON', async () => {
    const result = await cli('diff', multi, '--from', '1.1.0', '--to', 'current', '--format', 'json')
    const diff = JSON.parse(result.stdout)
    expect(diff.from).toBe('1.1.0')
    expect(diff.summary.flows.added).toBe(1)
    const login = diff.flows.find((flow: { id: string }) => flow.id === 'login')
    const social = login.cards.find((card: { id: string }) => card.id === 'login-social')
    expect(social.conditions.ifBlocked.after).toBe('Unavailable provider buttons are hidden.')
    const catalog = diff.flows.find((flow: { id: string }) => flow.id === 'catalog')
    expect(catalog.cards[0].views.web.after.image).toBe('shots/web/product-detail-v2.webp')
  })

  it('shows the same changes for the single-file example', async () => {
    const result = await cli('diff', path.join(single, 'featuremap.json'), '--from', '1.1.0', '--to', 'current', '--format', 'json')
    expect(JSON.parse(result.stdout).summary.cards).toEqual({ added: 2, removed: 0, changed: 3 })
  })

  it('reports "No changes." for identical versions', async () => {
    const result = await cli('diff', multi, '--from', '1.1.0', '--to', '1.1.0')
    expect(result.stdout).toContain('No changes.')
  })

  it('fails clearly for unknown versions, versions without a snapshot and missing flags', async () => {
    expect((await cli('diff', multi, '--from', '0.0.1', '--to', 'current')).stderr).toContain('not listed in versions[]')
    expect((await cli('diff', multi, '--from', '1.2.0', '--to', 'current')).stderr).toContain('no snapshot')
    expect((await cli('diff', multi, '--from', '1.0.0')).stderr).toContain('--to')
    expect((await cli('diff', multi, '--from', '1.0.0', '--to', 'current', '--format', 'xml')).code).toBe(1)
  })
})

describe('query', () => {
  const ids = async (...argv: string[]): Promise<string[]> => {
    const result = await cli('query', ...argv)
    expect(result.code).toBe(0)
    return JSON.parse(result.stdout).matches.map((match: { id: string }) => match.id)
  }

  it('filters by audience on the multi-file example', async () => {
    expect(await ids(multi, '--who', 'admin')).toEqual(['admin-order-list'])
    expect(await ids(multi, '--who', 'member')).toEqual(['product-list', 'product-detail', 'cart', 'payment', 'order-complete'])
  })

  it('filters by route, flow, card and keyword', async () => {
    expect(await ids(multi, '--route', '/products/99')).toEqual(['product-detail'])
    expect(await ids(multi, '--flow', 'login')).toEqual(['login-form', 'login-error', 'login-social'])
    expect(await ids(multi, '--card', 'K2')).toEqual(['payment'])
    expect(await ids(multi, '--keyword', 'receipt')).toEqual(['order-complete'])
  })

  it('returns the same answer for single-file and multi-file', async () => {
    const fromSingle = await cli('query', path.join(single, 'featuremap.json'), '--who', 'guest')
    const fromMulti = await cli('query', multi, '--who', 'guest')
    expect(fromSingle.stdout).toBe(fromMulti.stdout)
  })

  it('renders 5W1H, routes and code refs in Markdown', async () => {
    const result = await cli('query', multi, '--card', 'payment', '--format', 'md')
    expect(result.stdout).toContain('## Payment (`payment`) — Checkout')
    expect(result.stdout).toContain('- ifBlocked: Guests are sent to /login')
    expect(result.stdout).toContain('- routes: /checkout/payment')
    expect(result.stdout).toContain('- code: apps/web/src/pages/checkout/payment.tsx')
  })

  it('lists the steps of a story in order, in JSON and Markdown', async () => {
    const root = await copyExample('multi-file')
    const story = { id: 'order', title: 'Order', steps: [{ card: 'cart' }, { card: 'login-form', column: 'web' }, { card: 'cart' }] }
    await mkdir(path.join(root, 'stories'))
    await writeFile(path.join(root, 'stories/order.json'), JSON.stringify(story))

    expect(await ids(root, '--story', 'order')).toEqual(['cart', 'login-form', 'cart'])
    const { stdout } = await cli('query', root, '--story', 'order', '--format', 'md')
    expect(stdout.match(/^- step: .*$/gm)).toEqual(['- step: 1', '- step: 2 (web)', '- step: 3'])
  })

  it('returns zero matches without failing', async () => {
    const result = await cli('query', multi, '--who', 'nobody')
    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ total: 0, matches: [] })
  })
})

describe('dispatcher', () => {
  it('prints usage for --help and fails for unknown commands and unknown options', async () => {
    expect((await cli('--help')).stdout).toContain('featuremap <command>')
    expect((await cli('bogus')).code).toBe(1)
    const unknownOption = await cli('validate', multi, '--nope')
    expect(unknownOption.code).toBe(1)
    expect(unknownOption.stderr).toContain('--nope')
  })
})
