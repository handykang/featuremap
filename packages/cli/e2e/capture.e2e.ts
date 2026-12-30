import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadFeatureMap } from '@featuremap/schema'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchChromium } from '../src/capture/launch.js'
import { captureCommand, type CaptureResult } from '../src/commands/capture.js'
import { startSite, type Site } from './site.js'

const here = path.dirname(fileURLToPath(import.meta.url))
let site: Site

beforeAll(async () => {
  site = await startSite()
})
afterAll(() => site.close())
interface CardInput {
  id: string
  path: string
  image?: string
}

async function makeWorkspace() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-capture-e2e-'))
  const file = path.join(root, 'featuremap.json')

  async function writeMap(cards: CardInput[], captureConfig = '{}'): Promise<void> {
    const columns = [
      { key: 'web', label: 'Web', kind: 'web' },
      { key: 'phone', label: 'Phone', kind: 'web', frame: 'mobile' },
    ]
    const document = {
      schemaVersion: '1.0',
      meta: { name: 'E2E', lang: 'ko', frame: 'desktop', currentVersion: '1.0.0', columns },
      flows: [
        {
          id: 'main',
          title: 'Main',
          cards: cards.map(({ id, ...view }) => ({ id, title: id, views: { web: view, phone: { path: view.path } } })),
        },
      ],
    }
    await writeFile(file, JSON.stringify(document, null, 2))
    await writeConfig('featuremap.capture.mjs', captureConfig)
  }

  async function writeConfig(name: string, captureConfig: string): Promise<string> {
    const configFile = path.join(root, name)
    await writeFile(configFile, `export default { launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL }, ...${captureConfig} }`)
    return configFile
  }

  async function capture(...argv: string[]) {
    let stdout = ''
    const io = {
      stdout: (text: string) => (stdout += text),
      stderr: () => undefined,
      now: () => new Date('2026-12-26T00:00:00Z'),
      cwd: root,
    }
    const code = await captureCommand([file, '--base-url', site.url, '--json', ...argv], io)
    const { results } = JSON.parse(stdout) as { results: CaptureResult[] }
    return { code, results, statuses: results.map(({ status }) => status) }
  }

  async function readShots(): Promise<Record<string, string>> {
    const directory = path.join(root, 'shots')
    const names = await readdir(directory)
    return Object.fromEntries(
      await Promise.all(names.map(async (name) => [name, (await readFile(path.join(directory, name))).toString('base64')])),
    )
  }

  async function readShot(card: string) {
    const { flows } = await loadFeatureMap(file)
    return flows[0]!.cards.find(({ id }) => id === card)!.views!.web!.shot
  }

  async function replaceImage(from: string, to: string, bytes: Buffer): Promise<void> {
    await writeFile(path.join(root, to), bytes)
    await writeFile(file, (await readFile(file, 'utf8')).replace(from, to))
  }

  return { writeMap, writeConfig, capture, readShots, readShot, replaceImage }
}

async function toLossyWebp(png: Buffer): Promise<Buffer> {
  const browser = await launchChromium('capture', {
    searchFrom: [here],
    launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL },
  })
  try {
    const page = await browser.newPage()
    const converted = await page.evaluate(async (base64) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob())
      const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height })
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
      return canvas.toDataURL('image/webp', 0.8).split(',')[1]!
    }, png.toString('base64'))
    return Buffer.from(converted, 'base64')
  } finally {
    await browser.close()
  }
}

describe.concurrent('capture in a real browser', () => {
  it('takes identical desktop and phone shots of a lively page twice', async () => {
    const { writeMap, capture, readShots } = await makeWorkspace()
    await writeMap([{ id: 'lively', path: '/lively' }])
    await capture()
    const first = await readShots()

    await writeMap([{ id: 'lively', path: '/lively' }])
    await capture()
    const second = await readShots()

    expect(second['lively-web-2.webp']).toBe(first['lively-web.webp'])
    expect(second['lively-phone-2.webp']).toBe(first['lively-phone.webp'])
    expect((await capture()).statuses).toEqual(['unchanged', 'unchanged'])
  })

  it('saves only the screen that changed, also as WebP', async () => {
    const { writeMap, capture, readShots } = await makeWorkspace()
    const cards = [
      { id: 'home', path: '/', image: 'shots/home.webp' },
      { id: 'login', path: '/login', image: 'shots/login.webp' },
    ]
    await writeMap(cards)
    await capture('--column', 'web')
    const before = await readShots()

    site.title.text = '새 첫 화면'
    const { statuses } = await capture('--column', 'web')

    expect(statuses).toEqual(['saved', 'unchanged'])
    const after = await readShots()
    expect(after['login.webp']).toBe(before['login.webp'])
    expect(after['home.webp']).not.toBe(before['home.webp'])
    expect(Buffer.from(after['home.webp']!, 'base64').subarray(8, 12).toString()).toBe('WEBP')
  })

  it('sees through one-step color noise but not through a tiny real change', async () => {
    const { writeMap, capture } = await makeWorkspace()
    await writeMap([
      { id: 'shimmer', path: '/shimmer' },
      { id: 'detail', path: '/detail' },
    ])
    const captureWith = async (html: string) => {
      site.detail.html = html
      return (await capture('--column', 'web')).statuses
    }

    const statuses = [
      await captureWith('<p style="font-size:12px">남은 사진 11장</p>'),
      await captureWith('<p style="font-size:12px">남은 사진 11장</p>'),
      await captureWith('<p style="font-size:12px">남은 사진 1l장</p>'),
      await captureWith('<p style="font-size:12px;box-shadow:0 1px #f4f4f4">남은 사진 1l장</p>'),
    ]

    expect(statuses).toEqual([
      ['saved', 'saved'],
      ['unchanged', 'unchanged'],
      ['unchanged', 'saved'],
      ['unchanged', 'saved'],
    ])
  })

  it('follows stepTimeout and reducedMotion from the config', async () => {
    const { writeMap, capture } = await makeWorkspace()
    const waitForText = (text: string) => `{ path: '/motion', afterOpen: ({ page }) => page.getByText('${text}').waitFor() }`
    const cards = ['calm', 'moving', 'hasty', 'patient'].map((id) => ({ id, path: '/motion' }))
    await writeMap(
      cards,
      `{ cards: {
        calm: ${waitForText('줄임')},
        moving: { ...${waitForText('그대로')}, reducedMotion: 'no-preference' },
        hasty: { ...${waitForText('도착')}, stepTimeout: 100 },
        patient: { ...${waitForText('도착')}, stepTimeout: 5000 },
      } }`,
    )

    const { results } = await capture('--column', 'web')

    expect(results.map((result) => ('reason' in result ? result.reason : result.status))).toEqual([
      'saved',
      'saved',
      expect.stringMatching(/Timeout 100ms/),
      'saved',
    ])
  })

  it('runs the steps a card needs before the shot', async () => {
    const { writeMap, capture, readShots } = await makeWorkspace()
    const steps = `{ cards: { picked: { afterOpen: ({ page }) => page.getByRole('button').click() } } }`
    await writeMap([{ id: 'plain', path: '/picker' }, { id: 'picked', path: '/picker' }], steps)

    await capture('--column', 'web')

    const shots = await readShots()
    expect(shots['picked-web.webp']).not.toBe(shots['plain-web.webp'])
  })

  it('waits for data that arrives after the page', async () => {
    const cards = [{ id: 'slow', path: '/slow' }]
    const byDefault = await makeWorkspace()
    await byDefault.writeMap(cards)
    const withWaitFor = await makeWorkspace()
    await withWaitFor.writeMap(cards, `{ waitFor: 'text=다 불러왔어요' }`)

    await byDefault.capture('--column', 'web')
    await withWaitFor.capture('--column', 'web')

    expect(await byDefault.readShots()).toEqual(await withWaitFor.readShots())
  })

  it('does not wait for lazy images that are cut off, and waits for one that shows in part', async () => {
    const { writeMap, capture, readShots } = await makeWorkspace()
    const waitForImage = `{ afterOpen: ({ page }) => page.locator('img').evaluate((image) => image.decode()) }`
    await writeMap(
      [
        { id: 'clipped', path: '/clipped' },
        { id: 'half', path: '/half-clipped' },
        { id: 'loaded', path: '/half-clipped' },
      ],
      `{ cards: { loaded: ${waitForImage} } }`,
    )

    expect((await capture('--column', 'web')).statuses).toEqual(['saved', 'saved', 'saved'])

    const shots = await readShots()
    expect(shots['half-web.webp']).toBe(shots['loaded-web.webp'])
  })

  it('opens the page with the userAgent of the config', async () => {
    const { writeMap, capture } = await makeWorkspace()
    await writeMap([{ id: 'agent', path: '/agent' }], `{ stepTimeout: 2000, waitFor: 'text=Shop test browser', columns: { web: { userAgent: 'Shop test browser' } } }`)

    expect((await capture()).statuses).toEqual(['saved', 'failed'])
  })

  it('explains each failure and still captures the rest', async () => {
    const { writeMap, capture } = await makeWorkspace()
    await writeMap(
      [
        { id: 'missing', path: '/nope' },
        { id: 'members', path: '/members' },
        { id: 'restless', path: '/restless' },
        { id: 'broken', path: '/login' },
        { id: 'login', path: '/login' },
      ],
      `{ cards: { broken: { afterOpen: () => { throw new Error('no such button') } } } }`,
    )

    const { code, results } = await capture('--column', 'web')

    expect(code).toBe(1)
    expect(results.map((result) => ('reason' in result ? result.reason : result.status))).toEqual([
      expect.stringMatching(/^HTTP 404/),
      expect.stringMatching(/^redirected to .*\/login/),
      expect.stringMatching(/keeps changing/),
      'no such button',
      'saved',
    ])
  })

  it('leaves a compressed image alone until the screen changes', async () => {
    const { writeMap, writeConfig, capture, readShots, replaceImage } = await makeWorkspace()
    await writeMap([
      { id: 'webp', path: '/slow', image: 'shots/webp-web.png' },
      { id: 'avif', path: '/colors', image: 'shots/avif-web.png' },
    ])
    await capture('--column', 'web')
    const taken = await readShots()
    await replaceImage('shots/webp-web.png', 'shots/webp-web.webp', await toLossyWebp(Buffer.from(taken['webp-web.png']!, 'base64')))
    await replaceImage('shots/avif-web.png', 'shots/colors.avif', await readFile(path.join(here, 'fixtures/colors.avif')))

    expect((await capture('--column', 'web')).statuses).toEqual(['unchanged', 'unchanged'])

    const otherScreen = `{ afterOpen: ({ page }) => page.evaluate(() => document.body.append('new line')) }`
    const { results } = await capture('--column', 'web', '--config', await writeConfig('other.mjs', otherScreen))
    expect(results).toMatchObject([
      { status: 'saved', image: 'shots/webp-web.webp' },
      { status: 'saved', image: 'shots/avif-web.webp', unusedImage: 'shots/colors.avif' },
    ])
  })

  it('ignores a few pixels by maxDiffPixels in PNG, WebP and AVIF alike', async () => {
    const { writeMap, writeConfig, capture, readShots, replaceImage } = await makeWorkspace()
    const cards = [
      { id: 'png', path: '/login', image: 'shots/png.png' },
      { id: 'lossless', path: '/login', image: 'shots/lossless.webp' },
      { id: 'lossy', path: '/slow', image: 'shots/lossy.png' },
      { id: 'avif', path: '/colors', image: 'shots/avif.png' },
    ]
    const withDot = (width: number) =>
      `{ maxDiffPixels: 12, afterOpen: ({ page }) => page.evaluate(() => {
        document.body.insertAdjacentHTML('beforeend', '<i style="position:fixed;left:600px;top:500px;height:3px;width:${width}px;background:#123"></i>')
      }) }`
    await writeMap(cards, '{ maxDiffPixels: 12 }')
    await capture('--column', 'web')
    const lossyBytes = await toLossyWebp(Buffer.from((await readShots())['lossy.png']!, 'base64'))
    await replaceImage('shots/lossy.png', 'shots/lossy.webp', lossyBytes)
    await replaceImage('shots/avif.png', 'shots/colors.avif', await readFile(path.join(here, 'fixtures/colors.avif')))

    const few = await capture('--column', 'web', '--config', await writeConfig('few.mjs', withDot(4)))
    const more = await capture('--column', 'web', '--config', await writeConfig('more.mjs', withDot(5)))

    expect(few.results.map((result) => 'ignored' in result && result.ignored?.pixels)).toEqual([12, 12, 12, 12])
    expect(more.statuses).toEqual(['saved', 'saved', 'saved', 'saved'])
  })

  it('records that something was covered only when a selector found it on the screen', async () => {
    const { writeMap, capture, readShot } = await makeWorkspace()
    const settings = {
      masked: `{ mask: ['#email'] }`,
      hidden: `{ hide: ['#email'] }`,
      inside: `{ hide: ['.nickname'] }`,
      absent: `{ mask: ['#gone'], hide: ['.gone'] }`,
      invisible: `{ mask: ['#unseen'], hide: ['#unseen'] }`,
      below: `{ mask: ['#below'], hide: ['#below'] }`,
      mistyped: `{ hide: ['p:has-text("user")', '#['] }`,
      open: '{}',
    }
    const ids = Object.keys(settings)
    await writeMap(
      ids.map((id) => ({ id, path: '/profile' })),
      `{ cards: { ${Object.entries(settings).map(([id, value]) => `${id}: ${value}`)} } }`,
    )

    expect((await capture('--column', 'web')).statuses).toEqual(ids.map(() => 'saved'))

    const shots = await Promise.all(ids.map(async (id) => [id, (await readShot(id))!.masked]))
    expect(Object.fromEntries(shots)).toEqual({
      masked: true,
      hidden: true,
      inside: true,
      absent: false,
      invisible: false,
      below: false,
      mistyped: false,
      open: false,
    })
  })

  it.each(['mask', 'hide'])('captures a moving part once %s covers it', async (option) => {
    const { writeMap, capture } = await makeWorkspace()
    await writeMap([{ id: 'restless', path: '/restless' }], `{ ${option}: ['#count'] }`)

    expect((await capture('--column', 'web')).statuses).toEqual(['saved'])
  })
})
