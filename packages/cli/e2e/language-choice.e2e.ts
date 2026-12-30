import { copyFile, cp, mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, it, type TestContext } from 'vitest'
import { run } from '../src/cli.js'

const EXAMPLE = path.resolve(import.meta.dirname, '../../../examples/multi-file')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const pictureOf = (width: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="800"><rect width="${width}" height="800" fill="#8ab"/></svg>`
const DEFAULT_WIDTH = 400
const KOREAN_WIDTH = 410

let browser: Browser
let server: http.Server
let site: string
let folder: string

async function writeMap(): Promise<string> {
  const map = path.join(folder, 'map')
  await cp(EXAMPLE, map, { recursive: true })
  await mkdir(path.join(map, 'pictures'))
  await writeFile(path.join(map, 'pictures/login.svg'), pictureOf(DEFAULT_WIDTH))
  await writeFile(path.join(map, 'pictures/login-ko.svg'), pictureOf(KOREAN_WIDTH))
  const edit = async (file: string, change: (content: string) => string) => writeFile(path.join(map, file), change(await readFile(path.join(map, file), 'utf8')))
  await edit('flows/01-login.json', (content) => content.replace('shots/web/login-form.webp', 'pictures/login.svg'))
  await edit('locales/ko/01-login.json', (content) => {
    const locale = JSON.parse(content)
    locale.cards['login-form'].views.web = { image: 'pictures/login-ko.svg' }
    return JSON.stringify(locale)
  })
  return map
}

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-language-e2e-'))
  const map = await writeMap()
  const io = { stdout: () => {}, stderr: () => {}, now: () => new Date(), cwd: folder }
  const build = async (...options: string[]) => {
    if ((await run(['build', map, ...options], io)) !== 0) throw new Error(`build ${options.join(' ')} failed`)
  }
  await Promise.all([
    build('--out', path.join(folder, 'site/viewer')),
    build('--out', path.join(folder, 'site/reader'), '--reader'),
    build('--out', path.join(folder, 'alone.html'), '--single-file'),
  ])
  server = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const file = path.join(folder, 'site', pathname.endsWith('/') ? `${pathname}index.html` : pathname)
    const isFile = await stat(file).then((info) => info.isFile(), () => false)
    if (!isFile) return response.writeHead(404).end()
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  server?.close()
})

async function open(screen: BrowserContextOptions, onTestFinished: TestContext['onTestFinished']): Promise<{ page: Page; problems: string[] }> {
  const context = await browser.newContext({ ...screen, reducedMotion: 'reduce' })
  onTestFinished(() => context.close())
  context.setDefaultTimeout(10_000)
  const page = await context.newPage()
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => message.type() === 'error' && !message.text().includes('404') && problems.push(message.text()))
  return { page, problems }
}

const chooser = (page: Page) => page.getByRole('button', { name: /^(Language|언어|言語): / })
async function pick(page: Page, name: string) {
  await chooser(page).click()
  await page.getByRole('option', { name }).click()
}
const paramsOf = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams)
const languageOf = async (page: Page) => [await page.locator('html').getAttribute('lang'), await page.locator('[data-featuremap-viewer]').getAttribute('lang')]
const cameraOf = (page: Page) => page.locator('.fm-world').evaluate((world) => (world as HTMLElement).style.transform)
const scaleOf = (transform: string) => /scale\((.+)\)/.exec(transform)?.[1]

const PLACES = [
  { place: 'viewer', width: 'desktop', screen: DESKTOP },
  { place: 'viewer', width: 'phone', screen: PHONE },
  { place: 'reader', width: 'desktop', screen: DESKTOP },
  { place: 'reader', width: 'phone', screen: PHONE },
]

it.concurrent.for(PLACES)('changes the language of the $width $place, writes it in the address and remembers it', async ({ place, screen }, { expect, onTestFinished }) => {
  const { page, problems } = await open(screen, onTestFinished)
  await page.goto(`${site}/${place}/?flow=checkout&view=canvas`)
  await page.getByText('Payment', { exact: true }).first().waitFor()
  const before = { params: paramsOf(page), scale: scaleOf(await cameraOf(page)) }
  const box = await chooser(page).boundingBox()

  await pick(page, '日本語')
  await page.getByText('お支払い', { exact: true }).first().waitFor()

  expect(box!.x + box!.width).toBeLessThanOrEqual(screen.viewport.width)
  expect({ params: paramsOf(page), scale: scaleOf(await cameraOf(page)) }).toEqual({ ...before, params: { ...before.params, lang: 'ja' } })
  expect(await languageOf(page)).toEqual(['ja', 'ja'])
  expect(await page.title()).toBe('ショップフロント')

  await page.goto(`${site}/${place}/`)
  await expect.poll(() => languageOf(page)).toEqual(['ja', 'ja'])
  await page.goto(`${site}/${place}/?lang=ko`)
  await expect.poll(() => languageOf(page)).toEqual(['ko', 'ko'])
  expect(problems).toEqual([])
})

it.concurrent.for(PLACES)('never widens the page of the $width $place in any language', async ({ place, screen }, { expect, onTestFinished }) => {
  const { page } = await open(screen, onTestFinished)
  const widths: number[] = []
  for (const language of ['ko', 'en', 'ja']) {
    for (const search of ['view=canvas', 'view=list', 'card=payment']) {
      await page.goto(`${site}/${place}/?lang=${language}&${search}`)
      await page.locator(`[data-featuremap-viewer][lang="${language}"]`).waitFor()
      widths.push(await page.evaluate(() => document.documentElement.scrollWidth))
    }
  }
  expect(Math.max(...widths)).toBe(screen.viewport.width)
})

it.concurrent.for(PLACES)('keeps every control and language of the $width $place inside the screen', async ({ place, screen }, { expect, onTestFinished }) => {
  const { page } = await open(screen, onTestFinished)
  const rightEdges: number[] = []
  for (const language of ['ko', 'en', 'ja']) {
    await page.goto(`${site}/${place}/?lang=${language}&view=canvas`)
    await page.locator(`[data-featuremap-viewer][lang="${language}"]`).waitFor()
    await chooser(page).click()
    const controls = page.locator('header').first().getByRole('button').or(page.getByRole('option')).filter({ visible: true })
    await page.getByRole('option', { name: 'English' }).waitFor()
    rightEdges.push(...(await controls.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().right))))
  }
  expect(Math.max(...rightEdges)).toBeLessThanOrEqual(screen.viewport.width)
})

it.concurrent.for(PLACES)('keeps every button of an open card of the $width $place inside the screen', async ({ place, screen }, { expect, onTestFinished }) => {
  const { page } = await open(screen, onTestFinished)
  const rightEdges: number[] = []
  for (const language of ['ko', 'en', 'ja']) {
    await page.goto(`${site}/${place}/?lang=${language}&card=payment`)
    const panel = page.getByRole('dialog')
    await panel.waitFor()
    await expect.poll(() => panel.evaluate((element) => Math.round(element.getBoundingClientRect().right))).toBe(screen.viewport.width)
    rightEdges.push(...(await panel.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().right))))
  }
  expect(Math.max(...rightEdges)).toBeLessThanOrEqual(screen.viewport.width)
})

it.concurrent.for([{ language: 'ko' }, { language: 'en' }, { language: 'ja' }])('leaves the title of a card with a broken image whole in $language', async ({ language }, { expect, onTestFinished }) => {
  const { page } = await open(DESKTOP, onTestFinished)
  await page.goto(`${site}/viewer/?lang=${language}&view=canvas`)
  const card = page.locator('[data-canvas-node]').filter({ hasText: /Product detail|상품 상세|商品詳細/ })
  await card.getByText(/Image failed|불러오지|読み込め/).waitFor()
  const title = await card.locator('[data-card-title]').evaluate((element) => ({ text: element.scrollWidth, room: element.clientWidth }))
  expect(title.text).toBeLessThanOrEqual(title.room)
})

it.concurrent('keeps an open card open while the language changes', async ({ expect, onTestFinished }) => {
  const { page } = await open(DESKTOP, onTestFinished)
  await page.goto(`${site}/reader/?card=payment`)
  await page.getByRole('heading', { name: 'Payment' }).waitFor()

  await pick(page, '한국어')

  await page.getByRole('heading', { name: '결제 정보 입력' }).waitFor()
  expect(paramsOf(page)).toMatchObject({ card: 'payment', lang: 'ko' })
})

it.concurrent('is chosen with the keyboard, and the focus stays on the button', async ({ expect, onTestFinished }) => {
  const { page } = await open(DESKTOP, onTestFinished)
  await page.goto(`${site}/reader/`)
  await chooser(page).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'English' }).waitFor()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')

  await expect.poll(() => languageOf(page)).toEqual(['ko', 'ko'])
  await expect.poll(() => chooser(page).evaluate((button) => button === document.activeElement)).toBe(true)
})

it.concurrent('changes texts and pictures in one file without a network', async ({ expect, onTestFinished }) => {
  const received = await mkdtemp(path.join(folder, 'received-'))
  await copyFile(path.join(folder, 'alone.html'), path.join(received, 'map.html'))
  const { page, problems } = await open({ ...DESKTOP, offline: true }, onTestFinished)
  await page.goto(`${pathToFileURL(path.join(received, 'map.html')).href}?flow=login`)
  const pictureWidth = () => page.locator('[data-canvas-node] img').first().evaluate((image) => (image as HTMLImageElement).naturalWidth)
  await expect.poll(pictureWidth).toBe(DEFAULT_WIDTH)

  await pick(page, '한국어')
  await page.getByText('로그인 화면').first().waitFor()
  await expect.poll(pictureWidth).toBe(KOREAN_WIDTH)

  await pick(page, '日本語')
  await expect.poll(pictureWidth).toBe(DEFAULT_WIDTH)
  expect(problems).toEqual([])
})
