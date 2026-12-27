import { mkdtemp, readFile, stat } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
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

let browser: Browser
let server: http.Server
let site: string

async function build(example: string, base: string, out: string): Promise<void> {
  const io = { stdout: () => {}, stderr: () => {}, now: () => new Date(), cwd: os.tmpdir() }
  const code = await run(['build', path.join(EXAMPLES, example), '--reader', '--home', '/', '--theme', 'light', '--base', base, '-o', out], io)
  expect(code).toBe(0)
}

function serve(root: string): http.Server {
  return http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    if (pathname === '/' || pathname === '/favicon.ico') return response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>home</h1>')
    const file = path.join(root, pathname.endsWith('/') ? `${pathname}index.html` : pathname)
    const isFile = await stat(file).then((info) => info.isFile(), () => false)
    if (!isFile) return response.writeHead(404).end()
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  })
}

beforeAll(async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-reader-e2e-'))
  await Promise.all([build('photosorter', BASE, path.join(root, 'featuremap')), build('chulgang', '/tour/', path.join(root, 'tour'))])
  server = serve(root)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  server?.close()
})

async function openPhone(url: string, onTestFinished: TestContext['onTestFinished']): Promise<{ page: Page; failures: string[] }> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  onTestFinished(() => context.close())
  const page = await context.newPage()
  const failures: string[] = []
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(response.url())
  })
  page.on('pageerror', (error) => failures.push(error.message))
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

it.concurrent('opens with the whole map on a phone and moves it when a drag starts on a card', async ({ expect, onTestFinished }) => {
  const { page, failures } = await openPhone(BASE, onTestFinished)
  const cards = page.locator('[data-canvas-node]')
  await expect.poll(() => cards.count()).toBe(5)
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
