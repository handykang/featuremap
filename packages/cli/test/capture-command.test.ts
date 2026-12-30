import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadFeatureMap } from '@featuremap/schema'
import type { CaptureBrowser, ShotOutcome } from '../src/capture/browser.js'
import { fingerprintOf } from '../src/capture/fingerprint.js'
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

const decodeFake = (image: Buffer) => ({ width: 1, pixels: image.toString('base64') })
const fakeFingerprint = (screen: string) => fingerprintOf(decodeFake(Buffer.from(screen)))

function fakeBrowser(screens: Record<string, string | { fail: string }>, isMasked = false): CaptureBrowser {
  return {
    shoot: async ({ cardId }): Promise<ShotOutcome> => {
      const screen = screens[cardId] ?? { fail: 'not stubbed' }
      return typeof screen === 'string' ? { ok: true, png: Buffer.from(screen), isMasked } : { ok: false, reason: screen.fail }
    },
    isSameScreen: async (before, after) => before.equals(after),
    decode: async (image) => decodeFake(image),
    encode: async (png) => png,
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
    expect(cart!.views!.web).toMatchObject({ path: '/cart', image: 'shots/cart.png', checkedAt: '2026-12-26' })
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

    expect(await readdir(path.join(root, 'shots'))).toEqual(['cart.png', 'fresh-web.webp', 'home.png'])
    expect((await loadFeatureMap(root)).flows[0]!.cards[2]!.views!.web!.image).toBe('shots/fresh-web.webp')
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

  it.each([
    ['../../outside.png', 'shots/home-web.png'],
    ['../../../etc/passwd', 'shots/home-web.webp'],
    ['shots', 'shots/home-web.webp'],
    ['https://example.com/a.png', 'shots/home-web.webp'],
  ])('gives the card its own file when its image is %s', async (image, own) => {
    await writeJson('flows/main.json', { ...flow, cards: [{ id: 'home', title: 'Home', views: { web: { path: '/', image } } }] })

    await capture({ home: 'new home' })

    expect((await loadFeatureMap(root)).flows[0]!.cards[0]!.views!.web!.image).toBe(own)
  })

  it.each([
    ['WebP', '{}', 'shots/fresh-web.webp', 'webp'],
    ['lossless WebP', `{ imageFormat: 'webp-lossless' }`, 'shots/fresh-web.webp', 'webp-lossless'],
    ['PNG', `{ cards: { fresh: { imageFormat: 'png' } } }`, 'shots/fresh-web.png', 'png'],
  ])('saves a new image as %s with the config %s and leaves the extension of the others alone', async (_name, config, expected, format) => {
    await writeFile(path.join(root, 'featuremap.capture.mjs'), `export default ${config}`)
    const encoded: string[] = []
    const browser: CaptureBrowser = { ...fakeBrowser({ home: 'new home', fresh: 'fresh' }), encode: async (png, requested) => (encoded.push(requested), png) }
    const io = { stdout: () => undefined, stderr: () => undefined, now: () => CAPTURE_DAY, cwd: root }

    await captureCommand([root, ...BASE, '--card', 'home', '--card', 'fresh'], io, async () => browser)

    const [home, , fresh] = (await loadFeatureMap(root)).flows[0]!.cards
    expect([home!.views!.web!.image, fresh!.views!.web!.image]).toEqual(['shots/home.png', expected])
    expect(encoded).toEqual(['png', format])
  })

  it('explains a screen that is too large for WebP', async () => {
    const io = { stdout: '', stderr: '' }
    const browser: CaptureBrowser = { ...fakeBrowser({ fresh: 'fresh' }), encode: async () => null }

    await captureCommand(
      [root, ...BASE, '--card', 'fresh'],
      { stdout: (text) => (io.stdout += text), stderr: (text) => (io.stderr += text), now: () => CAPTURE_DAY, cwd: root },
      async () => browser,
    )

    expect(io.stderr).toMatch(/fresh · web: .*too large for \.webp.*imageFormat: 'png'/)
  })

  it('saves a new image at the path that is written on the card', async () => {
    await writeJson('flows/main.json', { ...flow, cards: [{ id: 'new', title: 'New', views: { web: { path: '/', image: 'pictures/web/new.webp' } } }] })

    await capture({ new: 'new screen' })

    expect(await readText('pictures/web/new.webp')).toBe('new screen')
  })

  it.each(['shots/new.avif', 'shots/new.jpg', 'shots/new'])('explains that it cannot write a new %s', async (image) => {
    await writeJson('flows/main.json', { ...flow, cards: [{ id: 'new', title: 'New', views: { web: { path: '/', image } } }, flow.cards[0]] })

    const result = await capture({ new: 'new screen', home: 'new home' })

    expect(result).toMatchObject({ code: 1, stderr: expect.stringMatching(/new · web: .*only write \.png and \.webp/) })
    expect(result.stderr).toContain(image)
    expect(await readdir(path.join(root, 'shots'))).toEqual(['cart.png', 'home.png'])
    expect(await readText('shots/home.png')).toBe('new home')
  })

  it('writes through a linked folder only when it stays in the repository', async () => {
    const outside = await mkdtemp(path.join(os.tmpdir(), 'featuremap-outside-'))
    await symlink(outside, path.join(root, 'linked'))
    await mkdir(path.join(root, 'real'))
    await symlink(path.join(root, 'real'), path.join(root, 'inside'))
    const cardAt = (id: string, image: string) => ({ id, title: id, views: { web: { path: '/', image } } })
    await writeJson('flows/main.json', { ...flow, cards: [cardAt('out', 'linked/deep/a.png'), cardAt('in', 'inside/b.png')] })

    const result = await capture({ out: 'secret', in: 'screen' })

    expect(result.stderr).toMatch(/^✗ out · web: .*linked\/deep\/a\.png.*outside/)
    expect(await readdir(outside)).toEqual([])
    expect(await readText('real/b.png')).toBe('screen')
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

describe('where a screenshot came from', () => {
  const oldShot = { source: 'manual', environment: 'production', build: '0.9', capturedAt: '2026-01-01', verification: 'verified', masked: true }

  async function writeHome(web: Record<string, unknown>): Promise<void> {
    await writeJson('flows/main.json', { ...flow, cards: [{ id: 'home', title: 'Home', views: { web } }] })
  }

  const readHome = async () => (await loadFeatureMap(root)).flows[0]!.cards[0]!.views!.web!

  it('replaces everything the map said about the old image', async () => {
    await writeHome({ ...view('home').web, shot: oldShot })

    await capture({ home: 'new home' })

    expect((await readHome()).shot).toEqual({
      source: 'capture',
      capturedAt: '2026-12-26',
      verification: 'unchecked',
      masked: false,
      fingerprint: fakeFingerprint('new home'),
    })
  })

  it('keeps what a person wrote while the screen stays the same', async () => {
    await writeHome({ ...view('home').web, shot: oldShot })
    const before = await readText('flows/main.json')

    const result = await capture(unchanged, '--environment', 'staging', '--build', '2.0')

    expect(result.stdout).toContain('0 saved, 1 unchanged')
    expect(await readText('flows/main.json')).toBe(before)
  })

  it('writes the environment and the build of a new image', async () => {
    await writeHome(view('home').web)
    await writeFile(path.join(root, 'featuremap.capture.mjs'), `export default { environment: 'staging', build: '1.0' }`)

    await capture({ home: 'new home' }, '--build', '2.0-rc1')

    expect((await readHome()).shot).toMatchObject({ environment: 'staging', build: '2.0-rc1' })
  })

  it.each([
    ['--environment', 'https://staging.example.com'],
    ['--environment', ''],
    ['--build', ''],
  ])('refuses %s "%s" before it opens a browser', async (option, value) => {
    await expect(capture(unchanged, option, value)).rejects.toThrow(`featuremap capture: ${option} `)
  })

  it('says when something on the screen was covered', async () => {
    await writeHome(view('home').web)
    const io = { stdout: () => undefined, stderr: () => undefined, now: () => CAPTURE_DAY, cwd: root }

    await captureCommand([root, ...BASE], io, async () => fakeBrowser({ home: 'new home' }, true))

    expect((await readHome()).shot!.masked).toBe(true)
  })
})

describe('an image that a person compressed', () => {
  const SCREEN = 'same screen!'
  const asJpeg = (text: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(text)])
  const sameSizeJpeg = asJpeg('small one')

  async function setImage(image: string, bytes: Buffer, fingerprint?: string): Promise<void> {
    await writeFile(path.join(root, image), bytes)
    const shot = fingerprint ? { shot: { source: 'capture', verification: 'verified', fingerprint } } : {}
    const web = { path: '/', image, checkedAt: '2026-01-01', ...shot }
    await writeJson('flows/main.json', { ...flow, cards: [{ id: 'home', title: 'Home', views: { web } }] })
  }

  it('is unchanged while the screen has the recorded fingerprint', async () => {
    await setImage('shots/home.jpg', sameSizeJpeg, fakeFingerprint(SCREEN))
    const before = await readText('flows/main.json')

    const result = await capture({ home: SCREEN })

    expect(result.stdout).toBe('= home · web: unchanged\n0 saved, 1 unchanged, 0 skipped, 0 failed\n')
    expect(await readText('flows/main.json')).toBe(before)
  })

  it.each([
    ['the screen changed', 'shots/home.jpg', sameSizeJpeg, fakeFingerprint('other screen')],
    ['no fingerprint is recorded', 'shots/home.jpg', sameSizeJpeg, undefined],
    ['the image has another size', 'shots/home.jpg', asJpeg('cut'), fakeFingerprint(SCREEN)],
    ['the image is not a lossy one', 'shots/home.png', Buffer.from('other  image'), fakeFingerprint(SCREEN)],
  ])('is taken again when %s', async (_reason, image, bytes, fingerprint) => {
    await setImage(image, bytes, fingerprint)

    expect((await capture({ home: SCREEN })).stdout).toContain('1 saved, 0 unchanged')
  })

  it('names the old file it leaves behind', async () => {
    await setImage('shots/home.jpg', sameSizeJpeg)

    const { stdout } = await capture({ home: SCREEN }, '--json')

    expect(JSON.parse(stdout).results).toEqual([
      { card: 'home', column: 'web', status: 'saved', image: 'shots/home-web.webp', unusedImage: 'shots/home.jpg' },
    ])
    expect(await readdir(path.join(root, 'shots'))).toContain('home.jpg')
  })

  it('does not call a file unused while a released version shows it', async () => {
    await setImage('shots/home.jpg', sameSizeJpeg)
    const released = JSON.parse(await readText('flows/main.json'))
    await writeJson('featuremap.config.json', { ...JSON.parse(await readText('featuremap.config.json')), versions: [{ version: '1.0.0' }] })
    await writeJson('versions/1.0.0.json', { schemaVersion: '1.0', version: '1.0.0', flows: [released] })

    expect((await capture({ home: SCREEN })).stdout).not.toContain('no longer used')
  })
})

describe('maxDiffPixels', () => {
  const CACHE = '.featuremap-cache'
  const allow = (settings: string) => writeFile(path.join(root, 'featuremap.capture.mjs'), `export default ${settings}`)
  const onlyHome = (web: object) => writeJson('flows/main.json', { ...flow, cards: [{ id: 'home', title: 'Home', views: { web } }] })
  const readHome = async () => (await loadFeatureMap(root)).flows[0]!.cards[0]!.views!.web!

  it('ignores a difference up to the limit and says how large it was', async () => {
    await allow('{ maxDiffPixels: 1 }')
    const before = await readText('flows/main.json')

    const { stdout } = await capture({ home: 'old homz', cart: 'odd carz' }, '--card', 'home', '--card', 'cart')

    expect(stdout).toBe(
      [
        '= home · web: unchanged, ignored 1 different pixel (50.0000% of the image, by up to 21 of 255)',
        '✓ cart · web: saved shots/cart.png',
        '1 saved, 1 unchanged (1 with small differences that maxDiffPixels ignored), 0 skipped, 0 failed\n',
      ].join('\n'),
    )
    expect(await readText('shots/home.png')).toBe('old home')
    expect(before).toContain('"checkedAt": "2026-01-01"')
  })

  it('puts the difference into --json', async () => {
    await allow('{ cards: { home: { maxDiffPixels: 1 } } }')

    const { stdout } = await capture({ home: 'old homz', cart: 'old carz' }, '--card', 'home', '--card', 'cart', '--json')

    expect(JSON.parse(stdout)).toMatchObject({
      saved: 1,
      unchanged: 1,
      ignored: 1,
      results: [{ status: 'unchanged', ignored: { pixels: 1, share: 0.5, largestStep: 21 } }, { card: 'cart', status: 'saved' }],
    })
  })

  it('keeps no originals and ignores nothing unless it is set', async () => {
    const { stdout } = await capture({ home: 'old homz' }, '--card', 'home')

    expect(stdout).toContain('1 saved, 0 unchanged, 0 skipped')
    expect(await readdir(root)).not.toContain(CACHE)
  })

  it('compares a compressed image through the original, by the same limit', async () => {
    await allow('{ maxDiffPixels: 1 }')
    await onlyHome({ path: '/', image: 'shots/home.png' })
    await capture({ home: 'same screen!' })
    await writeFile(path.join(root, 'shots/home.jpg'), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('small one')]))
    await onlyHome({ ...(await readHome()), image: 'shots/home.jpg' })

    expect((await capture({ home: 'same screen?' })).stdout).toContain('ignored 1 different pixel (33.3333%')
    expect((await capture({ home: 'some screen?' })).stdout).toContain('1 saved')
  })

  it('takes a compressed image again when its original is gone or is not the recorded one', async () => {
    await allow('{ maxDiffPixels: 1 }')
    const fingerprint = fakeFingerprint('same screen!')
    await writeFile(path.join(root, 'shots/home.jpg'), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('small one')]))
    await mkdir(path.join(root, CACHE, 'featuremap.config.json'), { recursive: true })
    await writeFile(path.join(root, CACHE, 'featuremap.config.json', `${fingerprint.slice(7)}.png`), 'same screen?')
    await onlyHome({ path: '/', image: 'shots/home.jpg', shot: { fingerprint } })

    expect((await capture({ home: 'same screen?' })).stdout).toContain('1 saved')
  })

  it('keeps the originals out of Git and drops the ones that no card uses', async () => {
    await allow('{ maxDiffPixels: 1 }')
    await onlyHome({ path: '/', image: 'shots/home.png' })
    for (const screen of ['screen 1', 'other  2', 'thing  3']) await capture({ home: screen })

    const names = await readdir(path.join(root, CACHE, 'featuremap.config.json'))

    expect(names.sort()).toEqual(['other  2', 'thing  3'].map((screen) => `${fakeFingerprint(screen).slice(7)}.png`).sort())
    expect(await readText(`${CACHE}/.gitignore`)).toBe('*\n')
  })

  it('keeps the originals of another map in the same folder', async () => {
    await allow('{ maxDiffPixels: 1 }')
    const { meta } = JSON.parse(await readText('featuremap.config.json'))
    const io = { stdout: () => undefined, stderr: () => undefined, now: () => CAPTURE_DAY, cwd: root }
    for (const name of ['a', 'b']) {
      const cards = [{ id: 'home', title: 'Home', views: { web: { path: '/', image: `shots/${name}.png` } } }]
      await writeJson(`${name}.json`, { schemaVersion: '1.0', meta, flows: [{ id: 'main', title: 'Main', cards }] })
      await captureCommand([path.join(root, `${name}.json`), ...BASE], io, async () => fakeBrowser({ home: `screen ${name}` }))
    }

    expect(await readdir(path.join(root, CACHE, 'a.json'))).toEqual([`${fakeFingerprint('screen a').slice(7)}.png`])
  })

  it.each(['-1', '1.5', '"5"'])('refuses %s', async (value) => {
    await allow(`{ maxDiffPixels: ${value} }`)

    await expect(capture({})).rejects.toThrow(/maxDiffPixels/)
  })
})

describe('capture --lang', () => {
  const KO = 'locales/ko/main.json'
  const INDEX = { home: 'old home', cart: 'old cart' }
  const readKo = async () => (await loadFeatureMap(root)).locales?.ko?.cards

  async function captureKo(screens: Record<string, string>, ...argv: string[]) {
    return capture(screens, '--card', 'home', '--card', 'cart', '--lang', 'ko', ...argv)
  }

  it('saves the screen of a language next to the default image, with its own record', async () => {
    const before = await readText('flows/main.json')

    const { stdout } = await captureKo({ home: '첫 화면', cart: 'old cart' })

    expect(stdout).toBe('✓ home · web · ko: saved shots/ko/home.webp\n= cart · web · ko: same as the default image\n1 saved, 1 unchanged, 0 skipped, 0 failed\n')
    expect(await readText('shots/ko/home.webp')).toBe('첫 화면')
    expect(await readText('flows/main.json')).toBe(before)
    expect(JSON.parse(await readText(KO))).toEqual({
      cards: {
        home: {
          views: {
            web: {
              image: 'shots/ko/home.webp',
              checkedAt: '2026-12-26',
              shot: { source: 'capture', capturedAt: '2026-12-26', verification: 'unchecked', masked: false, fingerprint: fakeFingerprint('첫 화면') },
            },
          },
        },
        cart: { views: { web: { sameAsDefault: true, checkedAt: '2026-12-26' } } },
      },
    })
  })

  it('changes no file on a second run, also on another day', async () => {
    await captureKo({ home: '첫 화면', cart: 'old cart' })
    const before = await readText(KO)
    await writeJson(KO, JSON.parse(before.replaceAll('2026-12-26', '2026-01-01')))
    const older = await readText(KO)

    const { stdout } = await captureKo({ home: '첫 화면', cart: 'old cart' }, '--json')

    expect(JSON.parse(stdout).results).toEqual([
      { card: 'home', column: 'web', language: 'ko', status: 'unchanged', image: 'shots/ko/home.webp' },
      { card: 'cart', column: 'web', language: 'ko', status: 'unchanged', image: 'shots/cart.png', sameAsDefault: true },
    ])
    expect(await readText(KO)).toBe(older)
  })

  it('goes back to the default image once the screens are the same, and to its own when they differ again', async () => {
    await captureKo({ ...INDEX, home: '첫 화면' })
    const { stdout } = await captureKo(INDEX)
    const same = await readKo()
    await captureKo({ ...INDEX, home: '새 화면' })

    expect(stdout).toContain('= home · web · ko: same as the default image (shots/ko/home.webp is no longer used)')
    expect(same?.home).toBeUndefined()
    expect((await readKo())?.home?.views?.web).toMatchObject({ image: 'shots/ko/home-2.webp', shot: { fingerprint: fakeFingerprint('새 화면') } })
  })

  it('writes into the file that has the texts of the card and keeps them', async () => {
    await writeJson('locales/ko/texts.json', { cards: { home: { title: '홈', views: { web: { note: '메모' } } } } })

    await captureKo({ home: '첫 화면', cart: '바구니' })

    expect(JSON.parse(await readText('locales/ko/texts.json')).cards.home).toMatchObject({ title: '홈', views: { web: { note: '메모', image: 'shots/ko/home.webp' } } })
    expect(Object.keys(JSON.parse(await readText(KO)).cards)).toEqual(['cart'])
  })

  it('takes the default language first, and skips a card that has no default image', async () => {
    const together = await capture({ fresh: 'fresh' }, '--card', 'fresh', '--lang', 'ko', '--lang', 'en')
    await writeJson(KO, { cards: {} })
    await writeJson('flows/main.json', flow)
    const alone = await capture({ fresh: 'fresh' }, '--card', 'fresh', '--lang', 'ko')

    expect(together.stdout).toContain('✓ fresh · web: saved shots/fresh-web.webp\n= fresh · web · ko: same as the default image\n')
    expect(alone.stdout).toContain('- fresh · web · ko: skipped, the card has no en image in this column yet. Capture en first')
  })

  it('keeps the languages of a map of one file inside it', async () => {
    const file = path.join(root, 'featuremap.json')
    const { meta } = JSON.parse(await readText('featuremap.config.json'))
    await writeFile(file, JSON.stringify({ schemaVersion: '1.0', meta, flows: [flow] }))
    const io = { stdout: () => undefined, stderr: () => undefined, now: () => CAPTURE_DAY, cwd: root }

    await captureCommand([file, ...BASE, '--card', 'home', '--lang', 'ko', '--lang', 'ja'], io, async () => fakeBrowser({ home: 'other' }))

    const { locales } = await loadFeatureMap(file)
    expect([locales?.ko, locales?.ja].map((locale) => locale?.cards?.home?.views?.web?.image)).toEqual(['shots/ko/home.webp', 'shots/ja/home.webp'])
  })

  it('refuses a language that featuremap does not have', async () => {
    await expect(capture({}, '--lang', 'fr')).rejects.toThrow('--lang must be one of ko, en, ja')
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
        return { ok: true, png: Buffer.from('screen'), isMasked: false }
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
    expect(saved).toEqual(cards.map(({ id }) => `shots/${id}-web.webp`))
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
