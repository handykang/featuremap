import path from 'node:path'
import { describe, expect, it } from 'vitest'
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
    expect(filesOfCodeRef(codeRef, folder, files)).toEqual(expected)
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
    await write('shots/cart-web.png', 'picture')
    await write('featuremap.capture.mjs', 'export default {}')

    expect((await affected(root)).unlinkedFiles).toEqual([])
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

describe('featuremap capture --affected', () => {
  async function capture(root: string, ...argv: string[]) {
    const shot: string[] = []
    const browser: CaptureBrowser = {
      shoot: async ({ cardId }) => {
        shot.push(cardId)
        return { ok: true, png: Buffer.from(cardId) }
      },
      encode: async (bytes) => ({ bytes, isSameAsBefore: false }),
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

  it('refuses --since alone instead of capturing everything', async () => {
    const { root } = await makeShop()

    await expect(capture(root, '--since', 'main')).rejects.toThrow(/--since needs --affected/)
  })
})
