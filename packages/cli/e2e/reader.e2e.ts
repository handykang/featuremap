import { mkdtemp, readFile, stat } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, expect, it, type TestContext } from 'vitest'
import { run } from '../src/cli.js'

const BASE = '/featuremap/'
const EXAMPLES = path.resolve(import.meta.dirname, '../../../examples')
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
}

const SITE_LINKS = `<a href="${BASE}">map</a>`
const PAGE_TRANSITION = '<style>@view-transition { navigation: auto; }</style>'

let browser: Browser
let server: http.Server
let site: string

async function build(example: string, base: string, out: string, options: string[] = []): Promise<void> {
  const io = { stdout: () => {}, stderr: () => {}, now: () => new Date(), cwd: os.tmpdir() }
  const code = await run(['build', path.join(EXAMPLES, example), '--reader', '--home', '/', '--theme', 'light', '--base', base, '-o', out, ...options], io)
  expect(code).toBe(0)
}

function serve(root: string): http.Server {
  return http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    if (pathname === '/' || pathname === '/favicon.ico') return response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>home</h1>')
    if (pathname === '/plain/') return response.writeHead(200, { 'content-type': 'text/html' }).end(SITE_LINKS)
    if (pathname === '/animated/') return response.writeHead(200, { 'content-type': 'text/html' }).end(`${PAGE_TRANSITION}${SITE_LINKS}`)
    const file = path.join(root, pathname.endsWith('/') ? `${pathname}index.html` : pathname)
    const isFile = await stat(file).then((info) => info.isFile(), () => false)
    if (!isFile) return response.writeHead(404).end()
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  })
}

beforeAll(async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-reader-e2e-'))
  await Promise.all([build('photosorter', BASE, path.join(root, 'featuremap')), build('chulgang', '/tour/', path.join(root, 'tour'), ['--button', 'Open my own app now=/app'])])
  server = serve(root)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  server?.close()
})

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }

const openPhone = (url: string, onTestFinished: TestContext['onTestFinished']) => open(PHONE, url, onTestFinished)

async function open(
  screen: BrowserContextOptions,
  url: string,
  onTestFinished: TestContext['onTestFinished'],
): Promise<{ page: Page; failures: string[] }> {
  const context = await browser.newContext(screen)
  onTestFinished(() => context.close())
  const page = await context.newPage()
  const failures: string[] = []
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(response.url())
  })
  page.on('pageerror', (error) => failures.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text())
  })
  await page.goto(`${site}${url}`)
  return { page, failures }
}

const isVideoReady = (page: Page) =>
  page.waitForFunction(() => [...document.querySelectorAll('video')].some(({ readyState, videoWidth }) => readyState >= 2 && videoWidth > 0))

it.concurrent('plays the replay under a sub path, also after a refresh', async ({ expect, onTestFinished }) => {
  const { page, failures } = await openPhone(BASE, onTestFinished)

  await page.getByRole('button', { name: '순서대로 보기' }).tap()
  await isVideoReady(page)
  expect(new URL(page.url()).pathname).toBe(BASE)
  expect(new URL(page.url()).searchParams.has('replay')).toBe(true)

  await page.reload()
  await isVideoReady(page)
  expect(failures).toEqual([])
})

it.concurrent('starts with a readable list on a phone and keeps the map after a refresh', async ({ expect, onTestFinished }) => {
  const { page, failures } = await openPhone(BASE, onTestFinished)
  await page.getByRole('main').locator('li').first().waitFor()
  expect(new URL(page.url()).search).toBe('')
  expect((await page.getByRole('main').locator('li').first().boundingBox())!.width).toBeGreaterThan(300)

  await page.getByRole('tab', { name: '지도' }).tap()
  const first = page.locator('[data-canvas-node]').first()
  await expect.poll(async () => (await first.boundingBox())?.width ?? 0).toBeGreaterThan(200)
  const box = (await first.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)

  await page.reload()
  await first.waitFor()
  expect(new URL(page.url()).searchParams.get('view')).toBe('canvas')
  expect(failures).toEqual([])
})

it.concurrent('starts with the map on a computer', async ({ expect, onTestFinished }) => {
  const { page } = await open(DESKTOP, BASE, onTestFinished)

  await expect.poll(() => page.locator('[data-canvas-node]').count()).toBe(5)
  expect(new URL(page.url()).search).toBe('')
})

it.concurrent.for([
  ['phone', PHONE],
  ['computer', DESKTOP],
] as const)('keeps the top bar usable when a card link opens on a %s', async ([, screen], { expect, onTestFinished }) => {
  const { page, failures } = await open(screen, '/tour/', onTestFinished)
  await page.getByRole('button', { name: '순서대로 보기' }).click()
  await page.getByRole('button', { name: '다음', exact: true }).last().click()
  await page.reload()
  const position = page.getByTestId('reader-position')
  await expect.poll(() => position.textContent()).toBe('2 / 8')

  await page.getByRole('button', { name: '순서대로 보기' }).click()

  await expect.poll(() => position.textContent()).toBe('1 / 8')
  const link = page.getByRole('link', { name: 'Open my own app now' })
  expect(new URL(await link.evaluate((element: HTMLAnchorElement) => element.href)).pathname).toBe('/app')
  await link.click({ trial: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.viewport.width)
  expect(failures).toEqual([])
})

it.concurrent.for(['/plain/', '/animated/'])('moves between %s and the map without a console error', async (siteUrl, { expect, onTestFinished }) => {
  const { page, failures } = await open(DESKTOP, siteUrl, onTestFinished)

  await page.getByRole('link', { name: 'map' }).click()
  await page.locator('[data-canvas-node]').first().waitFor()
  await page.goBack()
  await page.getByRole('link', { name: 'map' }).waitFor()
  await page.goForward()
  await page.locator('[data-canvas-node]').first().waitFor()
  await page.waitForTimeout(300)
  await page.evaluate((url) => location.assign(url), `${site}${siteUrl}`)
  await page.getByRole('link', { name: 'map' }).waitFor()
  await page.waitForTimeout(300)

  expect(failures).toEqual([])
})

it.concurrent('fits the whole map on a phone and moves it when a drag starts on a card', async ({ expect, onTestFinished }) => {
  const { page, failures } = await openPhone(`${BASE}?view=canvas`, onTestFinished)
  const cards = page.locator('[data-canvas-node]')
  await expect.poll(() => cards.count()).toBe(5)
  await page.getByRole('button', { name: '전체 보기' }).tap()
  await expect.poll(async () => (await cards.first().boundingBox())!.width).toBeLessThan(200)
  await page.waitForTimeout(500)
  const boxes = await Promise.all((await cards.all()).map((card) => card.boundingBox()))
  for (const box of boxes) {
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  }

  const [first] = boxes
  const touch = { x: first!.x + 20, y: first!.y + 20 }
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch] })
  for (const moved of [20, 40, 60]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...touch, x: touch.x + moved }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

  await expect.poll(async () => (await cards.first().boundingBox())!.x).toBeGreaterThan(first!.x + 30)
  expect(await page.getByRole('dialog').count()).toBe(0)
  expect(failures).toEqual([])
})

it.concurrent('goes card by card without a replay, keeps the card after a refresh and links home', async ({ expect, onTestFinished }) => {
  const { page, failures } = await openPhone('/tour/', onTestFinished)
  const position = page.getByTestId('reader-position')

  await page.getByRole('button', { name: '순서대로 보기' }).tap()
  await page.getByRole('button', { name: '다음', exact: true }).last().tap()
  await expect.poll(() => position.textContent()).toBe('2 / 8')
  await page.reload()
  await expect.poll(() => position.textContent()).toBe('2 / 8')
  await expect
    .poll(() => page.getByRole('dialog').locator('img').first().evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)

  await page.getByRole('dialog').getByRole('button', { name: '닫기', exact: true }).tap()
  await expect.poll(() => position.count()).toBe(0)
  await page.getByTestId('brand').tap()
  await expect.poll(() => new URL(page.url()).pathname).toBe('/')
  expect(failures).toEqual([])
})
