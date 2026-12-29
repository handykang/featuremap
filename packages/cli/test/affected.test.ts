import { mkdtemp, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaptureBrowser } from '../src/capture/browser.js'
import { affectedCommand } from '../src/commands/affected.js'
import { captureCommand } from '../src/commands/capture.js'
import { filesOfCodeRef, type AffectedReport } from '../src/git/affected.js'
import { makeGitWorkspace, makeIo, singleFileMap } from './git-workspace.js'

const CARDS = [
  { id: 'cart', title: 'Cart', views: { web: { path: '/cart' } }, agent: { codeRefs: ['src/cart.ts:12'] } },
  { id: 'login', title: 'Login', views: { web: { path: '/login' } }, agent: { codeRefs: ['src/login/'] } },
  { id: 'help', title: 'Help', views: { web: { path: '/help' } } },
  { id: 'gone', title: 'Gone', agent: { codeRefs: ['src/deleted.ts'] } },
]

const makeShop = () =>
  makeGitWorkspace({
    'featuremap.json': singleFileMap(CARDS),
    'src/cart.ts': 'cart',
    'src/login/form.ts': 'form',
    'src/shared.ts': 'shared',
  })

async function affected(root: string, ...argv: string[]): Promise<AffectedReport> {
  const { io, output } = makeIo(root)
  await affectedCommand(['featuremap.json', '--json', ...argv], io)
  return JSON.parse(output.stdout) as AffectedReport
}

describe('filesOfCodeRef', () => {
  const files = ['src/a.ts', 'src/a.tsx', 'src/pages/[id].tsx', 'apps/web/src/a.ts', 'src/deep/er/b.ts']

  it.each([
    ['src/a.ts', '', ['src/a.ts']],
    ['./src/a.ts:10-20', '', ['src/a.ts']],
    ['src/a.ts#Cart', '', ['src/a.ts']],
    ['src/pages/[id].tsx', '', ['src/pages/[id].tsx']],
    ['src/deep', '', ['src/deep/er/b.ts']],
    ['src/*.ts', '', ['src/a.ts']],
    ['src/**/*.ts', '', ['src/a.ts', 'src/deep/er/b.ts']],
    ['src/a.ts', 'apps/web/featuremap', ['src/a.ts', 'apps/web/src/a.ts']],
    ['src', 'elsewhere', ['src/a.ts', 'src/a.tsx', 'src/pages/[id].tsx', 'src/deep/er/b.ts']],
    ['signIn', '', []],
    ['.', '', []],
  ])('%s from "%s"', (codeRef, folder, expected) => {
    expect(filesOfCodeRef(codeRef, [folder], files)).toEqual(expected)
  })
})

describe('featuremap affected', () => {
  it('finds cards from saved, unsaved and new files on this branch', async () => {
    const { root, write, save } = await makeShop()
    await write('src/cart.ts', 'new cart')
    save()
    await write('src/login/new.ts', 'not added to Git yet')

    const { cards } = await affected(root)

    expect(cards).toEqual([
      { id: 'cart', title: 'Cart', files: ['src/cart.ts'] },
      { id: 'login', title: 'Login', files: ['src/login/new.ts'] },
    ])
  })

  it('ignores what other people changed on main meanwhile', async () => {
    const { root, write, save, git } = await makeShop()
    git('switch', '--quiet', 'main')
    await write('src/cart.ts', 'changed on main')
    save()
    git('switch', '--quiet', 'feature')

    expect((await affected(root)).cards).toEqual([])
  })

  it('names every place where a card may be missed', async () => {
    const { root, write } = await makeShop()
    await write('src/shared.ts', 'new shared')
    const { io, output } = makeIo(root)

    await affectedCommand(['featuremap.json'], io)

    expect(await affected(root)).toMatchObject({
      unlinkedFiles: ['src/shared.ts'],
      cardsWithoutCodeRefs: ['help'],
      staleCodeRefs: [{ card: 'gone', codeRef: 'src/deleted.ts' }],
    })
    expect(output.stderr).toMatch(/may be missed[^:]*:\n {4}help\n[^]*gone: src\/deleted\.ts\n[^]*src\/shared\.ts\n/)
  })

  it('does not count the map and its screenshots as code', async () => {
    const { root, write } = await makeShop()
    for (const type of ['png', 'webp', 'avif', 'jpg', 'jpeg']) await write(`shots/cart-web.${type}`, 'picture')
    await write('featuremap.capture.mjs', 'export default {}')

    expect((await affected(root)).unlinkedFiles).toEqual([])
  })

  it('does not count the images that the map showed before, or the ones in folders under shots', async () => {
    const withImage = (image: string) => singleFileMap([...CARDS, { id: 'home', title: 'Home', views: { web: { image } } }])
    const { root, write, git } = await makeGitWorkspace({
      'map/featuremap.json': withImage('pictures/home.png'),
      'map/pictures/home.png': 'old',
      'map/pictures/logo.png': 'part of the app',
      'map/shots/web/unused.PNG': 'old',
    })
    git('rm', '--quiet', 'map/pictures/home.png')
    await write('map/featuremap.json', withImage('pictures/home.webp'))
    await write('map/pictures/home.webp', 'new')
    await write('map/pictures/logo.png', 'new')
    await write('map/shots/web/unused.PNG', 'new')

    expect((await affected(path.join(root, 'map'))).unlinkedFiles).toEqual(['map/pictures/logo.png'])
  })

  it('does not count the stories of a multi-file map as code', async () => {
    const { flows, ...config } = JSON.parse(singleFileMap(CARDS)) as { flows: unknown[] }
    const { root, write } = await makeGitWorkspace({
      'map/featuremap.config.json': JSON.stringify(config),
      'map/flows/main.json': JSON.stringify(flows[0]),
    })
    await write('map/stories/order.json', JSON.stringify({ id: 'order', title: 'Order', steps: [{ card: 'cart' }] }))
    await write('map/stories/order.ts', 'code')
    const { io, output } = makeIo(root)

    await affectedCommand(['map', '--json'], io)

    expect((JSON.parse(output.stdout) as AffectedReport).unlinkedFiles).toEqual(['map/stories/order.ts'])
  })

  it('still counts code in a folder that is named like one of the map', async () => {
    const { root, write } = await makeShop()
    await write('versions/api.ts', 'code')
    await write('shots/camera.ts', 'code')

    expect((await affected(root)).unlinkedFiles).toEqual(['shots/camera.ts', 'versions/api.ts'])
  })

  it.each([
    [['--since', 'nope'], /unknown branch or SHA "nope"/],
    [['--since', '--output=x'], /argument|unknown branch or SHA/],
  ])('explains %j', async (argv, message) => {
    const { root } = await makeShop()

    await expect(affected(root, ...argv)).rejects.toThrow(message)
  })
})

describe('featuremap affected with the code in another repository', () => {
  const makeApp = () =>
    makeGitWorkspace({ 'src/cart.ts': 'cart', 'src/login/form.ts': 'form', 'packages/web/src/cart.ts': 'cart', 'docs/a.md': 'a' })

  async function makeMapFolder(): Promise<string> {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-map-'))
    await writeFile(path.join(folder, 'featuremap.json'), singleFileMap(CARDS))
    return folder
  }

  afterEach(() => vi.unstubAllEnvs())

  it('says that --repo is missing instead of only "0 affected"', async () => {
    const { root } = await makeGitWorkspace({ 'featuremap.json': singleFileMap(CARDS) })
    const { io, output } = makeIo(root)

    await affectedCommand(['featuremap.json'], io)

    expect(output.stderr).toMatch(/no codeRef matches a file[^]*--repo <folder>/)
    expect((await affected(root)).hint).toContain('--repo <folder>')
  })

  it('does not suggest --repo when some codeRefs match', async () => {
    const { root } = await makeShop()

    expect(await affected(root)).not.toHaveProperty('hint')
  })

  it('suggests --repo when the map is outside Git', async () => {
    await expect(affected(await makeMapFolder())).rejects.toThrow(/needs a Git repository[^]*--repo <folder>/)
  })

  it('reads branches and files from --repo, for a map outside Git or in its own repository', async () => {
    const app = await makeApp()
    await app.write('src/cart.ts', 'new cart')
    const own = await makeGitWorkspace({ 'featuremap.json': singleFileMap(CARDS) })
    own.git('branch', '--delete', '--force', 'main')

    for (const root of [await makeMapFolder(), own.root]) {
      const report = await affected(root, '--repo', path.relative(root, app.root), '--since', 'main')
      expect(report.cards).toEqual([{ id: 'cart', title: 'Cart', files: ['src/cart.ts'] }])
      expect(report.staleCodeRefs).toEqual([{ card: 'gone', codeRef: 'src/deleted.ts' }])
    }
  })

  it('reads codeRefs from a folder inside the other repository', async () => {
    const app = await makeApp()
    await app.write('packages/web/src/cart.ts', 'new cart')

    const { cards } = await affected(await makeMapFolder(), '--repo', path.join(app.root, 'packages/web'))

    expect(cards).toMatchObject([{ id: 'cart', files: ['packages/web/src/cart.ts'] }])
  })

  it('gives the same answer when --repo is the repository that holds the map', async () => {
    const { root, write } = await makeGitWorkspace({
      'apps/web/map/featuremap.json': singleFileMap(CARDS),
      'apps/web/src/cart.ts': 'cart',
    })
    await write('apps/web/src/cart.ts', 'new cart')
    await write('apps/web/map/shots/cart-web.png', 'picture')
    const link = path.join(await mkdtemp(path.join(os.tmpdir(), 'featuremap-link-')), 'app')
    await symlink(root, link)
    const map = path.join(root, 'apps/web/map')

    const report = await affected(map)

    expect(report).toMatchObject({ cards: [{ id: 'cart' }], unlinkedFiles: [] })
    expect(await affected(map, '--repo', root)).toEqual(report)
    expect(await affected(map, '--repo', link)).toEqual(report)
  })

  it('counts a file that is only named like the map of another repository', async () => {
    const app = await makeApp()
    await app.write('featuremap.json', '{}')

    expect((await affected(await makeMapFolder(), '--repo', app.root)).unlinkedFiles).toEqual(['featuremap.json'])
  })

  it('uses --repo inside a Git hook, where GIT_DIR names the current repository', async () => {
    const app = await makeApp()
    await app.write('src/cart.ts', 'new cart')
    const own = await makeGitWorkspace({ 'featuremap.json': singleFileMap(CARDS) })
    vi.stubEnv('GIT_DIR', path.join(own.root, '.git'))
    vi.stubEnv('GIT_INDEX_FILE', path.join(own.root, '.git/index'))

    expect((await affected(own.root, '--repo', app.root)).cards).toMatchObject([{ id: 'cart' }])
  })

  it('explains a --repo that is no folder or has no Git', async () => {
    const root = await makeMapFolder()

    await expect(affected(root, '--repo', 'nope')).rejects.toThrow(/--repo is not a folder: .*nope/)
    await expect(affected(root, '--repo', '.')).rejects.toThrow(/--repo is not in a Git repository/)
  })
})

describe('featuremap affected --ignore and --shared', () => {
  const twoFlows = JSON.stringify({
    ...JSON.parse(singleFileMap([])),
    flows: [
      { id: 'main', title: 'Main', cards: CARDS },
      { id: 'pay', title: 'Pay', cards: [{ id: 'card', title: 'Card' }] },
    ],
  })
  const makeStyledShop = (config = '{}') =>
    makeGitWorkspace({
      'featuremap.json': twoFlows,
      'featuremap.capture.mjs': `export default ${config}`,
      'src/cart.ts': 'cart',
      'src/login/form.ts': 'form',
      'src/styles/base.css': 'base',
      'src/pay/total.ts': 'total',
    })
  const idsOf = ({ cards }: AffectedReport) => cards.map(({ id }) => id)

  it('leaves ignored files out of the cards and of the files without a card', async () => {
    const { root, write } = await makeStyledShop()
    await write('src/login/form.test.ts', 'test')
    await write('docs/guide.md', 'guide')

    const report = await affected(root, '--ignore', '**/*.test.ts', '--ignore', 'docs/**')

    expect(report).toMatchObject({ cards: [], unlinkedFiles: [] })
  })

  it('does not call a codeRef stale because its deleted file is ignored', async () => {
    const { root, git } = await makeStyledShop()
    git('rm', '--quiet', 'src/cart.ts')

    const { staleCodeRefs } = await affected(root, '--ignore', 'src/cart.ts')

    expect(staleCodeRefs).toEqual([{ card: 'gone', codeRef: 'src/deleted.ts' }])
  })

  it('takes every card when a shared file changes', async () => {
    const { root, write } = await makeStyledShop()
    await write('src/styles/base.css', 'new base')
    await write('src/cart.ts', 'new cart')

    const report = await affected(root, '--shared', 'src/styles/**')

    expect(idsOf(report)).toEqual(['cart', 'login', 'help', 'gone', 'card'])
    expect(report.cards[0]!.files).toEqual(['src/cart.ts', 'src/styles/base.css'])
    expect(report).toMatchObject({ unlinkedFiles: [], cardsWithoutCodeRefs: [] })
  })

  it('takes one flow when the config limits a shared file, and adds the command line to it', async () => {
    const { root, write } = await makeStyledShop(
      `{ affected: { ignore: ['docs/**'], shared: [{ files: ['src/pay/**'], flows: ['pay'] }] } }`,
    )
    await write('src/pay/total.ts', 'new total')
    await write('src/styles/base.css', 'new base')
    await write('docs/guide.md', 'guide')

    const limited = await affected(root, '--ignore', 'src/styles')

    expect(limited).toMatchObject({ cards: [{ id: 'card', files: ['src/pay/total.ts'] }], unlinkedFiles: [] })
    expect(idsOf(await affected(root, '--shared', 'src/styles'))).toHaveLength(5)
  })

  it('reads the same settings from --config', async () => {
    const { root, write } = await makeStyledShop()
    await write('other.mjs', `export default { affected: { ignore: ['src/**', 'other.mjs'] } }`)
    await write('src/cart.ts', 'new cart')

    expect(await affected(root, '--config', 'other.mjs')).toMatchObject({ cards: [], unlinkedFiles: [] })
  })

  it('names shared patterns that match no file', async () => {
    const { root } = await makeStyledShop()
    const { io, output } = makeIo(root)

    await affectedCommand(['featuremap.json', '--shared', 'src/style/**'], io)

    expect(output.stderr).toMatch(/shared patterns match no file:\n {4}src\/style\/\*\*\n/)
  })

  it.each([
    [`{ affected: { shared: [{ files: ['src'], flows: ['nope'] }] } }`, /unknown flow in the capture config "nope"/],
    [`{ affected: { shared: ['src'] } }`, /affected\.shared\.0/],
  ])('rejects the config %s', async (config, message) => {
    const { root } = await makeStyledShop(config)

    await expect(affected(root)).rejects.toThrow(message)
  })
})

describe('featuremap capture --affected', () => {
  async function capture(root: string, ...argv: string[]) {
    const shot: string[] = []
    const browser: CaptureBrowser = {
      shoot: async ({ cardId }) => {
        shot.push(cardId)
        return { ok: true, png: Buffer.from(cardId), isMasked: false }
      },
      isSameScreen: async () => false,
      decode: async (image) => ({ width: 1, pixels: image.toString('base64') }),
      encode: async (bytes) => bytes,
      close: async () => undefined,
    }
    const { io, output } = makeIo(root)
    const target = path.join(root, 'featuremap.json')
    const code = await captureCommand([target, '--base-url', 'http://localhost:3000', ...argv], io, async () => browser)
    return { code, shot, ...output }
  }

  it('captures only the cards whose code changed and says which it may miss', async () => {
    const { root, write } = await makeShop()
    await write('src/cart.ts', 'new cart')

    const result = await capture(root, '--affected')

    expect(result).toMatchObject({ code: 0, shot: ['cart'], stderr: expect.stringContaining('help') })
  })

  it('captures nothing, not everything, when no card is affected', async () => {
    const { root } = await makeShop()

    expect(await capture(root, '--affected')).toMatchObject({ code: 0, shot: [], stdout: expect.stringContaining('0 saved') })
  })

  it('puts the same warnings into --json', async () => {
    const { root } = await makeShop()

    const { stdout, stderr } = await capture(root, '--affected', '--json')

    expect(JSON.parse(stdout).affected.cardsWithoutCodeRefs).toEqual(['help'])
    expect(stderr).toBe('')
  })

  it('takes the code from --repo and shared files from --shared', async () => {
    const { root } = await makeGitWorkspace({ 'featuremap.json': singleFileMap(CARDS) })
    const app = await makeGitWorkspace({ 'src/cart.ts': 'cart', 'src/base.css': 'base' })
    await app.write('src/cart.ts', 'new cart')
    const fromApp = ['--affected', '--repo', app.root]

    expect((await capture(root, ...fromApp)).shot).toEqual(['cart'])
    await app.write('src/base.css', 'new base')
    expect((await capture(root, ...fromApp, '--shared', 'src/*.css')).shot).toEqual(['cart', 'login', 'help'])
  })
})
