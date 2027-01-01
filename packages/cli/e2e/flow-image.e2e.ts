import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, firefox, webkit, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, describe, it, type TestContext } from 'vitest'
import { writeSizedMap } from '../../../tools/viewer-map/sample/sized-map.mjs'
import { run } from '../src/cli.js'
import { startDevServer, type DevServer } from '../src/dev-server.js'

const BROWSERS = { chromium, firefox, webkit }
const BROWSER = (process.env.FEATUREMAP_E2E_BROWSER ?? 'chromium') as keyof typeof BROWSERS
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, ...(BROWSER === 'firefox' ? {} : { isMobile: true }) }
const MARGIN = 32
const SAVE_TIMEOUT_MS = 45_000
const LONG_TITLE = '아주 긴 이름을 가진 화면이라서 카드 한 줄에는 도저히 다 들어가지 않는 배송지와 결제 수단 고르기'

type Kind = 'wide' | 'phone' | 'long' | 'banner'
type Finish = TestContext['onTestFinished']
const SIZES: Record<Kind, [number, number]> = { wide: [1280, 800], phone: [390, 844], long: [1280, 6000], banner: [2400, 500] }
const SCREENS: Array<{ id: string; title: string; kind: Kind; color: string }> = [
  { id: 'cart', title: '장바구니', kind: 'wide', color: '#ff0000' },
  { id: 'pay', title: LONG_TITLE, kind: 'phone', color: '#00c800' },
  { id: 'terms', title: '약관', kind: 'long', color: '#0000ff' },
  { id: 'event', title: '행사', kind: 'banner', color: '#ff00ff' },
  { id: 'done', title: '주문 완료', kind: 'wide', color: '#00dcdc' },
]
const JOINED = { id: 'join-form', title: '가입', kind: 'wide', color: '#ff9600' } as const
const OTHER = { id: 'other', title: '다른 화면', kind: 'wide', color: '#7d00ff' } as const

const cardOf = ({ id, title, kind }: { id: string; title: string; kind: Kind }, col: number, row = 0) => ({
  id,
  title,
  position: { col, row },
  views: { [kind === 'phone' ? 'phone' : 'web']: { image: `shots/${id}.svg` } },
})

async function writeMap(folder: string): Promise<string> {
  await mkdir(path.join(folder, 'shots'), { recursive: true })
  for (const { id, kind, color } of [...SCREENS, JOINED, OTHER]) {
    const [width, height] = SIZES[kind]
    await writeFile(path.join(folder, 'shots', `${id}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/></svg>`)
  }
  const map = {
    schemaVersion: '1.0',
    meta: {
      name: '모리 상점',
      lang: 'ko',
      frame: 'desktop',
      currentVersion: '1.0.0',
      columns: [{ key: 'web', label: '웹', kind: 'web' }, { key: 'phone', label: '휴대폰', kind: 'web', frame: 'phone' }],
    },
    flows: [
      {
        id: 'order',
        title: '주문 / 배송: "빠른" 것?',
        cards: [...SCREENS.map((screen, index) => cardOf(screen, index)), { id: 'help', title: '도움말', kind: 'guide', subtitle: '전화로도 주문해요', position: { col: 1, row: 1 } }],
        uses: [{ id: 'join', flow: 'join-flow', position: { col: 0, row: 1 } }],
        edges: [...SCREENS.slice(1).map(({ id }, index) => ({ from: SCREENS[index]!.id, to: id, label: '다음' })), { from: 'join', to: 'pay', label: '가입 완료' }],
      },
      { id: 'join-flow', title: '가입하기', cards: [cardOf(JOINED, 0)], edges: [] },
      { id: 'other-flow', title: '다른 흐름', cards: [cardOf(OTHER, 0)], edges: [] },
    ],
  }
  const file = path.join(folder, 'featuremap.json')
  await writeFile(file, JSON.stringify(map))
  return file
}

let browser: Browser
let folder: string
let orders: DevServer
let large: DevServer
let site: http.Server
let places: Record<'개발 서버' | '정적 빌드' | 'HTML 파일 하나', string>

const io = () => ({ stdout: () => {}, stderr: () => {}, now: () => new Date(), cwd: folder })

async function serveFolder(root: string): Promise<http.Server> {
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
  const server = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const file = path.join(root, pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
    const body = await readFile(file).catch(() => null)
    response.writeHead(body ? 200 : 404, { 'content-type': types[path.extname(file)] ?? 'text/plain' }).end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-flow-image-'))
  const [orderMap, largeMap] = await Promise.all([writeMap(path.join(folder, 'orders')), writeSizedMap(path.join(folder, 'large'), 60, 'ko')])
  const serve = (target: string) => startDevServer({ target, port: 0, portExplicit: true, host: '127.0.0.1' })
  const [first, second, ...codes] = await Promise.all([
    serve(orderMap),
    serve(largeMap),
    run(['build', orderMap, '--out', 'site'], io()),
    run(['build', orderMap, '--single-file', '--out', 'map.html'], io()),
  ])
  if (codes.some((code) => code !== 0)) throw new Error('The maps were not built')
  orders = first
  large = second
  site = await serveFolder(path.join(folder, 'site'))
  places = {
    '개발 서버': orders.url,
    '정적 빌드': `http://127.0.0.1:${(site.address() as { port: number }).port}`,
    'HTML 파일 하나': pathToFileURL(path.join(folder, 'map.html')).href,
  }
  browser = await BROWSERS[BROWSER].launch({ channel: BROWSER === 'chromium' ? process.env.FEATUREMAP_E2E_CHANNEL : undefined })
})
afterAll(async () => {
  await browser?.close()
  await Promise.all([orders?.close(), large?.close()])
  site?.close()
  await rm(folder, { recursive: true, force: true })
})

async function open(onTestFinished: Finish, address: string, screen: BrowserContextOptions = DESKTOP): Promise<Page> {
  const context = await browser.newContext(screen)
  onTestFinished(() => context.close())
  context.setDefaultTimeout(10_000)
  const page = await context.newPage()
  await page.goto(address)
  await page.locator('[data-canvas-node]').first().waitFor()
  return page
}

interface Saved {
  bytes: Buffer
  fileName: string
}

const buttonOf = (page: Page, flowId: string) => page.locator(`[data-flow-image="${flowId}"]`)

async function collect(page: Page, pick: () => Promise<unknown>): Promise<Saved> {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: SAVE_TIMEOUT_MS }), pick()])
  await page.locator('[data-flow-image-notice="saved"]').waitFor()
  return { bytes: await readFile(await download.path()), fileName: download.suggestedFilename().normalize('NFC') }
}

const saveWithKeys = (page: Page, flowId = 'order') =>
  collect(page, async () => {
    await buttonOf(page, flowId).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'PNG 저장' }).waitFor()
    await page.keyboard.press('Enter')
  })

interface Seen {
  width: number
  height: number
  areas: Record<string, { left: number; top: number; right: number; bottom: number; share: number } | null>
  marginColors: number
  frameSides: number
  corner: number[]
}

function look(page: Page, { bytes }: Saved, colors: readonly string[]): Promise<Seen> {
  return page.evaluate(
    `(async () => {
      const bytes = Uint8Array.from(atob('${bytes.toString('base64')}'), (character) => character.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const { width, height } = bitmap
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, width, height)
      const at = (x, y) => { const i = (y * width + x) * 4; return [data[i], data[i + 1], data[i + 2], data[i + 3]] }
      const near = (a, b) => Math.abs(a[0] - b[0]) < 6 && Math.abs(a[1] - b[1]) < 6 && Math.abs(a[2] - b[2]) < 6
      const areas = {}
      for (const color of ${JSON.stringify(colors)}) {
        const wanted = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
        let [left, top, right, bottom, count] = [width, height, -1, -1, 0]
        for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
          const i = (y * width + x) * 4
          if (Math.abs(data[i] - wanted[0]) > 5 || Math.abs(data[i + 1] - wanted[1]) > 5 || Math.abs(data[i + 2] - wanted[2]) > 5) continue
          count += 1
          if (x < left) left = x
          if (x > right) right = x
          if (y < top) top = y
          if (y > bottom) bottom = y
        }
        areas[color] = count === 0 ? null : { left, top, right: right + 1, bottom: bottom + 1, share: count / ((right - left + 1) * (bottom - top + 1)) }
      }
      const corner = at(0, 0)
      const scale = window.__scale
      const edge = Math.floor(${MARGIN} * scale) - 2
      const marginColors = new Set()
      const note = (x, y) => marginColors.add(at(x, y).join())
      for (let x = 0; x < width; x += 1) for (let depth = 0; depth < edge; depth += 3) { note(x, depth); note(x, height - 1 - depth) }
      for (let y = 0; y < height; y += 1) for (let depth = 0; depth < edge; depth += 3) { note(depth, y); note(width - 1 - depth, y) }
      const middle = [Math.floor(width / 2), Math.floor(height / 2)]
      const crossesFrame = (x, y, dx, dy) => Array.from({ length: Math.ceil(4 * scale) + 4 }, (_, step) => at(x + dx * step, y + dy * step)).some((color) => !near(color, corner))
      const frameSides = [[edge, middle[1], 1, 0], [width - 1 - edge, middle[1], -1, 0], [middle[0], edge, 0, 1], [middle[0], height - 1 - edge, 0, -1]].filter((side) => crossesFrame(...side)).length
      return { width, height, areas, marginColors: marginColors.size, frameSides, corner }
    })()`,
  )
}

const boxOf = (page: Page, flowId = 'order') =>
  buttonOf(page, flowId).evaluate((button) => {
    const { width, height } = (button.parentElement!.parentElement as HTMLElement).style
    return { width: parseFloat(width), height: parseFloat(height) }
  })

const screensOf = (page: Page) =>
  page.locator('[data-canvas-node][data-flow="order"] [data-card-screen]').evaluateAll((images) =>
    Object.fromEntries(images.map((image) => [image.closest('[data-item]')!.getAttribute('data-item'), { width: image.clientWidth, height: image.clientHeight }])),
  )

async function inspect(page: Page, saved: Saved, flowId = 'order', colors: readonly string[] = [...SCREENS, JOINED, OTHER].map(({ color }) => color)) {
  const box = await boxOf(page, flowId)
  const width = saved.bytes.readUInt32BE(16)
  const scale = width / (box.width + MARGIN * 2)
  await page.evaluate((value) => Object.assign(globalThis, { __scale: value }), scale)
  return { box, scale, seen: await look(page, saved, colors) }
}

describe('the image of one flow', () => {
  it.for(['개발 서버', '정적 빌드', 'HTML 파일 하나'] as const)('has every screen of that flow and nothing else from %s', async (place, { expect, onTestFinished }) => {
    const page = await open(onTestFinished, places[place])

    const saved = await saveWithKeys(page)
    const { box, scale, seen } = await inspect(page, saved)
    const shown = await screensOf(page)

    expect(saved.fileName).toBe('모리-상점-주문-배송-빠른-것.png')
    expect(scale).toBeGreaterThanOrEqual(2)
    expect(Math.abs(seen.height - (box.height + MARGIN * 2) * scale)).toBeLessThan(2)
    for (const { id, kind, color } of SCREENS) {
      const area = seen.areas[color]!
      const frame = shown[id]!
      const [width, height] = SIZES[kind]
      const isCut = kind === 'long'
      const ratio = isCut ? frame.width / width : Math.min(frame.width / width, frame.height / height)
      const drawn = { width: width * ratio, height: Math.min(frame.height, height * ratio) }
      expect(area, id).not.toBeNull()
      expect(Math.abs((area.right - area.left) / scale - drawn.width), `${id} width`).toBeLessThan(2)
      expect(Math.abs((area.bottom - area.top) / scale - drawn.height), `${id} height`).toBeLessThan(2)
      expect(area.share, `${id} is one whole screen`).toBeGreaterThan(0.97)
    }
    expect(seen.areas[JOINED.color], 'the reused flow').not.toBeNull()
    expect(seen.areas[OTHER.color], 'the other flow').toBeNull()
    expect({ marginColors: seen.marginColors, frameSides: seen.frameSides }).toEqual({ marginColors: 1, frameSides: 4 })
  })

  it('is the same when a card is chosen, its handle is out and the map is zoomed far out', async ({ expect, onTestFinished }) => {
    const page = await open(onTestFinished, `${orders.url}/?flow=order`)
    const plain = await saveWithKeys(page)

    await page.locator('[data-item="cart"]').focus()
    await page.keyboard.press('ArrowRight')
    await page.locator('[data-grip] button').first().waitFor()
    for (let step = 0; step < 12; step += 1) await page.keyboard.press('-')
    const busy = await saveWithKeys(page)

    expect(await page.locator('main [data-canvas-node] >> xpath=ancestor::*[@data-zoom]').first().getAttribute('data-zoom')).not.toBe('near')
    expect(await page.locator('[data-item="cart"][aria-current]').count()).toBe(1)
    expect(busy.bytes.equals(plain.bytes)).toBe(true)
  })

  it('follows the theme and the image size of the viewer', async ({ expect, onTestFinished }) => {
    const page = await open(onTestFinished, `${orders.url}/?flow=order`)
    const usual = await inspect(page, await saveWithKeys(page))
    await page.evaluate(`localStorage.setItem('featuremap:theme', 'dark')`)
    await page.reload()
    await page.getByRole('button', { name: '보기 설정', exact: true }).click()
    await page.getByRole('slider', { name: '이미지 크기' }).fill('20')
    await page.keyboard.press('Escape')

    const changed = await inspect(page, await saveWithKeys(page))

    const widthOf = ({ seen, scale }: typeof usual) => (seen.areas['#ff0000']!.right - seen.areas['#ff0000']!.left) / scale
    expect(widthOf(changed) / widthOf(usual)).toBeCloseTo(2, 1)
    expect(Math.max(...usual.seen.corner.slice(0, 3))).toBeGreaterThan(230)
    expect(Math.max(...changed.seen.corner.slice(0, 3))).toBeLessThan(40)
  })

  it('can be saved with a finger on a phone', async ({ expect, onTestFinished }) => {
    const page = await open(onTestFinished, `${orders.url}/?flow=order`, PHONE)

    const saved = await collect(page, async () => {
      await buttonOf(page, 'order').tap()
      await page.getByRole('menuitem', { name: 'PNG 저장' }).tap()
    })

    const { seen } = await inspect(page, saved)
    expect(SCREENS.filter(({ color }) => seen.areas[color] === null)).toEqual([])
    expect(seen.marginColors).toBe(1)
    expect(seen.height).toBeGreaterThan(seen.width)
  })

  it('is less sharp instead of broken when 20 cards are four times as large', async ({ expect, onTestFinished }) => {
    const page = await open(onTestFinished, `${large.url}/?flow=f0`)
    const settings = { imagePercent: 400 }
    await page.evaluate(`(() => { const key = 'featuremap:view-settings'; localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), ...${JSON.stringify(settings)} })) })()`)
    await page.reload()
    await page.locator('[data-canvas-node]').first().waitFor()

    const { box, scale, seen } = await inspect(page, await saveWithKeys(page, 'f0'), 'f0', [])

    expect(box.width).toBeGreaterThan(5000)
    expect(scale).toBeGreaterThanOrEqual(0.999)
    expect(scale).toBeLessThan(2)
    expect({ marginColors: seen.marginColors, frameSides: seen.frameSides }).toEqual({ marginColors: 1, frameSides: 4 })
  })

  it('is not saved, and says why, when the browser has no canvas that large', async ({ expect, onTestFinished }) => {
    const page = await open(onTestFinished, `${orders.url}/?flow=order`)
    await page.evaluate(`HTMLCanvasElement.prototype.getContext = () => null`)
    let hasFile = false
    page.on('download', () => (hasFile = true))

    await buttonOf(page, 'order').click()
    await page.getByRole('menuitem', { name: 'PNG 저장' }).click()

    await page.locator('[data-flow-image-notice="tooLarge"]').waitFor()
    expect(hasFile).toBe(false)
  })

  it.runIf(BROWSER === 'chromium')('can be copied', async ({ expect, onTestFinished }) => {
    const page = await open(onTestFinished, `${orders.url}/?flow=order`)
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])

    await buttonOf(page, 'order').click()
    await page.getByRole('menuitem', { name: 'PNG 복사' }).click()
    await page.locator('[data-flow-image-notice="copied"]').waitFor()

    const size = await page.evaluate(`(async () => {
      const [item] = await navigator.clipboard.read()
      const { width } = await createImageBitmap(await item.getType('image/png'))
      return width
    })()`)
    expect(size).toBeGreaterThan(2000)
  })

  it.runIf(BROWSER === 'chromium')('is the same from the command line', async ({ expect, onTestFinished }) => {
    const page = await open(onTestFinished, `${orders.url}/?flow=order`)
    const saved = await saveWithKeys(page)
    const map = path.join(folder, 'orders/featuremap.json')
    await writeFile(path.join(folder, 'orders/featuremap.capture.mjs'), `export default { launchOptions: { channel: ${JSON.stringify(process.env.FEATUREMAP_E2E_CHANNEL)} } }`)

    const code = await run(['image', map, '--flow', 'order', '--out', 'images/order.png'], io())

    expect(code).toBe(0)
    expect((await readFile(path.join(folder, 'images/order.png'))).equals(saved.bytes)).toBe(true)
  })
})
