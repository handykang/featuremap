import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadFeatureMap } from '@featuremap/schema'
import type { CaptureBrowser, ShotOutcome } from '../src/capture/browser.js'
import { lockFileOf, withMapLock } from '../src/capture/map-lock.js'
import { captureCommand } from '../src/commands/capture.js'
import { formatDate } from '../src/io.js'

const CAPTURE_DAY = new Date('2026-12-26T00:00:00Z')
const BASE = ['--base-url', 'http://localhost:3000']

let root: string

function view(name: string) {
  return { web: { path: `/${name}`, image: `shots/${name}.png`, checkedAt: '2026-01-01' } }
}

const flow = {
  id: 'main',
  title: 'Main',
  cards: [
    { id: 'home', title: 'Home', views: view('home') },
    { id: 'cart', title: 'Cart', views: view('cart') },
    { id: 'fresh', title: 'Fresh', views: { web: { path: '/fresh' } } },
  ],
  edges: [],
}

async function writeJson(relative: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true })
  await writeFile(path.join(root, relative), `${JSON.stringify(value, null, 2)}\n`)
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-capture-'))
  const meta = { name: 'Shop', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] }
  await writeJson('featuremap.config.json', { schemaVersion: '1.0', meta })
  await writeJson('flows/main.json', flow)
  await mkdir(path.join(root, 'shots'))
  await writeFile(path.join(root, 'shots/home.png'), 'old home')
  await writeFile(path.join(root, 'shots/cart.png'), 'old cart')
})

function fakeBrowser(screens: Record<string, string | { fail: string }>): CaptureBrowser {
  return {
    shoot: async ({ cardId }): Promise<ShotOutcome> => {
      const screen = screens[cardId] ?? { fail: 'not stubbed' }
      return typeof screen === 'string' ? { ok: true, png: Buffer.from(screen) } : { ok: false, reason: screen.fail }
    },
    encode: async (png, _format, previous) => ({ bytes: png, isSameAsBefore: previous?.equals(png) ?? false }),
    close: async () => undefined,
  }
}

async function capture(screens: Parameters<typeof fakeBrowser>[0], ...argv: string[]) {
  const io = { stdout: '', stderr: '' }
  const code = await captureCommand(
    [root, ...BASE, ...argv],
    { stdout: (text) => (io.stdout += text), stderr: (text) => (io.stderr += text), now: () => CAPTURE_DAY, cwd: root },
    async () => fakeBrowser(screens),
  )
  return { code, ...io }
}

const readText = (relative: string) => readFile(path.join(root, relative), 'utf8')
const unchanged = { home: 'old home', cart: 'old cart' }

describe('capture', () => {
  it.each([
    ['--since', 'main'],
    ['--repo', '.'],
    ['--ignore', 'docs/**'],
    ['--shared', 'src/styles/**'],
  ])('refuses %s without --affected instead of capturing everything', async (option, value) => {
    await expect(capture({}, option, value)).rejects.toThrow(`${option} needs --affected`)
  })

  it('replaces only the screens that changed', async () => {
    const result = await capture({ ...unchanged, cart: 'new cart' }, '--card', 'home', '--card', 'cart')

    expect(result).toMatchObject({ code: 0, stdout: expect.stringContaining('1 saved, 1 unchanged, 0 skipped, 0 failed') })
    expect(await readText('shots/cart.png')).toBe('new cart')
    const [home, cart] = (await loadFeatureMap(root)).flows[0]!.cards
    expect(home!.views!.web!.checkedAt).toBe('2026-01-01')
    expect(cart!.views!.web).toEqual({ path: '/cart', image: 'shots/cart.png', checkedAt: '2026-12-26' })
  })

  it('dates a card the first time it is checked, even when its screen is the same', async () => {
    const home = { id: 'home', title: 'Home', views: { web: { path: '/home', image: 'shots/home.png' } } }
    await writeJson('flows/main.json', { ...flow, cards: [home] })

    const result = await capture(unchanged)

    expect(result.stdout).toContain('0 saved, 1 unchanged')
    expect((await loadFeatureMap(root)).flows[0]!.cards[0]!.views!.web!.checkedAt).toBe('2026-12-26')
  })

  it('leaves the JSON byte for byte when nothing changed', async () => {
    const before = await readText('flows/main.json')

    await capture(unchanged, '--card', 'home', '--card', 'cart')

    expect(await readText('flows/main.json')).toBe(before)
  })

  it('changes nothing on a second run', async () => {
    const screens = { home: 'a', cart: 'b', fresh: 'c' }
    await capture(screens)
    const before = await readText('flows/main.json')

    const second = await capture(screens)

    expect(second.stdout).toContain('0 saved, 3 unchanged')
    expect(await readText('flows/main.json')).toBe(before)
  })

  it('keeps the old image, says why and goes on when a card fails', async () => {
    const result = await capture({ home: { fail: 'HTTP 500 at /home' }, cart: 'new cart', fresh: 'fresh' })

    expect(result).toMatchObject({ code: 1, stderr: '✗ home · web: HTTP 500 at /home\n' })
    expect(await readText('shots/home.png')).toBe('old home')
    expect(await readText('shots/cart.png')).toBe('new cart')
  })

  it('adds an image to a card that had none, without leftovers', async () => {
    await capture({ fresh: 'fresh' }, '--card', 'fresh')

    expect(await readdir(path.join(root, 'shots'))).toEqual(['cart.png', 'fresh-web.png', 'home.png'])
    expect((await loadFeatureMap(root)).flows[0]!.cards[2]!.views!.web!.image).toBe('shots/fresh-web.png')
  })

  it('never overwrites an image that a released version still shows', async () => {
    await writeJson('featuremap.config.json', {
      ...JSON.parse(await readText('featuremap.config.json')),
      versions: [{ version: '1.0.0' }],
    })
    await writeJson('versions/1.0.0.json', { schemaVersion: '1.0', version: '1.0.0', flows: [flow] })

    await capture({ home: 'new home' }, '--card', 'home')

    expect(await readText('shots/home.png')).toBe('old home')
    expect(await readText('shots/home-web.png')).toBe('new home')
  })

  it('gives a card its own image when another card shares the current one', async () => {
    const [home, cart] = flow.cards
    await writeJson('flows/main.json', { ...flow, cards: [home, { ...cart, views: view('home') }] })

    await capture({ cart: 'new cart' }, '--card', 'cart')

    expect(await readText('shots/home.png')).toBe('old home')
    expect(await readText('shots/cart-web.png')).toBe('new cart')
  })

  it.each(['../../outside.png', '../../../etc/passwd', 'shots', 'https://example.com/a.png'])('gives the card its own file when its image is %s', async (image) => {
    await writeJson('flows/main.json', { ...flow, cards: [{ id: 'home', title: 'Home', views: { web: { path: '/', image } } }] })

    await capture({ home: 'new home' })

    expect((await loadFeatureMap(root)).flows[0]!.cards[0]!.views!.web!.image).toBe('shots/home-web.png')
  })

  it('goes on with the other cards when one image cannot be written', async () => {
    const blocked = { id: 'home', title: 'Home', views: { web: { path: '/', image: 'flows/main.json/a.png' } } }
    await writeJson('flows/main.json', { ...flow, cards: [blocked, flow.cards[1]] })

    const result = await capture({ home: 'new home', cart: 'new cart' })

    expect(result).toMatchObject({ code: 1, stderr: expect.stringMatching(/^✗ home · web: could not save/) })
    expect(await readText('shots/cart.png')).toBe('new cart')
  })

  it('updates a single-file map in place', async () => {
    const file = path.join(root, 'featuremap.json')
    const { meta } = JSON.parse(await readText('featuremap.config.json'))
    await writeFile(file, JSON.stringify({ schemaVersion: '1.0', meta, versions: [], flows: [flow] }, null, 4))
    const io = { stdout: () => undefined, stderr: () => undefined, now: () => CAPTURE_DAY, cwd: root }

    await captureCommand([file, ...BASE, '--card', 'home'], io, async () => fakeBrowser({ home: 'new home' }))

    expect(await readText('featuremap.json')).toMatch(/^\{\n    "schemaVersion"/)
    expect((await loadFeatureMap(file)).flows[0]!.cards[0]!.views!.web!.checkedAt).toBe('2026-12-26')
  })

  it('prints machine-readable results with --json', async () => {
    const result = await capture({ home: 'new home' }, '--card', 'home', '--json')

    expect(JSON.parse(result.stdout)).toEqual({
      saved: 1,
      unchanged: 0,
      skipped: 0,
      failed: 0,
      results: [{ card: 'home', column: 'web', status: 'saved', image: 'shots/home.png' }],
    })
  })
})

describe('capture day', () => {
  const { TZ } = process.env
  afterEach(() => {
    process.env.TZ = TZ
  })

  it.each([
    ['Asia/Seoul', '2026-12-28'],
    ['UTC', '2026-12-27'],
    ['America/New_York', '2026-12-27'],
  ])('is the day on the clock in %s', (zone, day) => {
    process.env.TZ = zone

    expect(formatDate(new Date('2026-12-27T15:30:00Z'))).toBe(day)
  })
})

describe('capture concurrency', () => {
  async function countSimultaneous(config: string, ...argv: string[]): Promise<number> {
    await writeFile(path.join(root, 'featuremap.capture.mjs'), `export default ${config}`)
    let [open, most] = [0, 0]
    const browser: CaptureBrowser = {
      ...fakeBrowser({}),
      shoot: async () => {
        open += 1
        most = Math.max(most, open)
        await new Promise((resolve) => setImmediate(resolve))
        open -= 1
        return { ok: true, png: Buffer.from('screen') }
      },
    }
    const io = { stdout: () => undefined, stderr: () => undefined, now: () => CAPTURE_DAY, cwd: root }
    await captureCommand([root, ...BASE, ...argv], io, async () => browser)
    return most
  }

  it.each([
    ['opens three cards at once by default', '{}', [], 3],
    ['opens one at a time when the config says so', '{ concurrency: 1 }', [], 1],
    ['lets the option win over the config', '{ concurrency: 1 }', ['--concurrency', '2'], 2],
  ])('%s', async (_name, config, argv, expected) => {
    expect(await countSimultaneous(config, ...argv)).toBe(expected)
  })

  it.each(['0', '-1', '1.5', 'many'])('refuses --concurrency=%s', async (value) => {
    await expect(capture(unchanged, `--concurrency=${value}`)).rejects.toThrow(/--concurrency must be/)
  })

  it('keeps every result when several runs share one map', async () => {
    const cards = Array.from({ length: 8 }, (_, index) => ({ id: `card${index}`, title: 'Card', views: { web: { path: '/' } } }))
    await writeJson('flows/main.json', { ...flow, cards })

    await Promise.all(cards.map(({ id }) => capture({ [id]: id }, '--card', id)))

    const saved = (await loadFeatureMap(root)).flows[0]!.cards.map(({ views }) => views!.web!.image)
    expect(saved).toEqual(cards.map(({ id }) => `shots/${id}-web.png`))
  })

  it('never overwrites a shared image when two runs capture the same card', async () => {
    const [home, cart] = flow.cards
    await writeJson('flows/main.json', { ...flow, cards: [home, { ...cart, views: view('home') }] })

    await Promise.all([capture({ cart: 'new cart' }, '--card', 'cart'), capture({ cart: 'newer cart' }, '--card', 'cart')])

    expect(await readText('shots/home.png')).toBe('old home')
    expect((await loadFeatureMap(root)).flows[0]!.cards[1]!.views!.web!.image).toBe('shots/cart-web.png')
  })

  it('takes over from a run that was killed', async () => {
    const lock = await lockFileOf(path.join(root, 'featuremap.config.json'))
    const { pid } = spawnSync(process.execPath, ['--version'])
    await writeFile(lock, String(pid))

    expect((await capture({ home: 'new home' }, '--card', 'home')).code).toBe(0)
  })

  it('names the file to delete when another run never finishes', async () => {
    const entry = path.join(root, 'featuremap.config.json')
    const lock = await lockFileOf(entry)

    const waiting = withMapLock(entry, () => withMapLock(entry, async () => undefined, 20))

    await expect(waiting).rejects.toThrow(`delete ${lock}`)
  })
})
