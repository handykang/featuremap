import { readFile, stat } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, it, type TestContext } from 'vitest'

const WEBSITE = path.resolve(import.meta.dirname, '../../../apps/web/dist')
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const SCREENS = [['desktop', DESKTOP], ['phone', PHONE]] as const

let browser: Browser
let server: http.Server
let site: string

beforeAll(async () => {
  server = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    const file = path.join(WEBSITE, pathname.endsWith('/') ? `${pathname}index.html` : pathname)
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

interface Visit {
  screen?: BrowserContextOptions
  locale?: string
  saved?: string
}

async function open(address: string, { screen = DESKTOP, locale = 'en-US', saved }: Visit, onTestFinished: TestContext['onTestFinished']): Promise<Page> {
  const context = await browser.newContext({ ...screen, locale })
  onTestFinished(() => context.close())
  await context.route((url) => url.origin !== site, (route) => route.abort())
  if (saved) await context.addInitScript((language) => localStorage.setItem('featuremap:language', language), saved)
  context.setDefaultTimeout(10_000)
  const page = await context.newPage()
  await page.goto(`${site}${address}`)
  return page
}

const languageOf = async (page: Page) => ({
  korean: await page.getByRole('tab', { name: '목록', exact: true }).count(),
  english: await page.getByRole('tab', { name: 'List', exact: true }).count(),
  viewer: await page.locator('[data-featuremap-viewer]').getAttribute('lang'),
  page: await page.locator('html').getAttribute('lang'),
})
const KOREAN = { korean: 1, english: 0, viewer: 'ko', page: 'ko' }
const ENGLISH = { korean: 0, english: 1, viewer: 'en', page: 'en' }

const VISITS: Array<[string, string, Visit, typeof KOREAN]> = [
  ['a link from the Korean page', '/demo/?lang=ko', {}, KOREAN],
  ['a link from the English page to a Korean map', '/demo/?lang=en', { locale: 'ko-KR' }, ENGLISH],
  ['a link from the Korean page over an earlier choice', '/demo/?lang=ko', { saved: 'en' }, KOREAN],
  ['an earlier choice of English on a Korean map', '/demo/?dataset=chulgang', { saved: 'en' }, ENGLISH],
  ['an earlier choice of Korean on an English map', '/demo/?dataset=shopfront', { saved: 'ko' }, KOREAN],
  ['a Korean map with nothing chosen', '/demo/?dataset=chulgang', {}, KOREAN],
  ['an English map with nothing chosen', '/demo/?dataset=shopfront', { locale: 'ko-KR' }, ENGLISH],
]

const CASES = SCREENS.flatMap(([width, screen]) =>
  VISITS.map(([name, address, visit, expected]) => ({ width, name, address, visit: { ...visit, screen }, expected })),
)

it.concurrent.for(CASES)('$width: $name decides the language', async ({ address, visit, expected }, { expect, onTestFinished }) => {
  const page = await open(address, visit, onTestFinished)
  await expect.poll(() => languageOf(page)).toEqual(expected)
})

it.concurrent('opens in Korean from the button on the Korean home page', async ({ expect, onTestFinished }) => {
  const page = await open('/ko/', {}, onTestFinished)
  await page.getByRole('link', { name: '데모 열기' }).first().click()
  await expect.poll(() => languageOf(page)).toEqual(KOREAN)
  expect(await page.title()).toBe('featuremap 데모')
})

it.concurrent('follows the map when another map is picked and no language was chosen', async ({ expect, onTestFinished }) => {
  const page = await open('/demo/?dataset=chulgang', {}, onTestFinished)
  await expect.poll(() => languageOf(page)).toEqual(KOREAN)
  await page.getByRole('button', { name: 'JSON 불러오기' }).waitFor()
  await page.getByRole('link', { name: 'featuremap 소개 페이지' }).waitFor()

  await page.getByRole('button', { name: 'Shopfront (여러 파일)' }).click()
  await expect.poll(() => languageOf(page)).toEqual(ENGLISH)
  await page.getByRole('button', { name: 'Load JSON' }).waitFor()
  await page.getByRole('link', { name: 'featuremap home page' }).waitFor()

  await page.getByRole('button', { name: '출강이오 (Korean sample)' }).click()
  await expect.poll(() => languageOf(page)).toEqual(KOREAN)
  expect(new URL(page.url()).searchParams.get('lang')).toBeNull()
})

it.concurrent.for(SCREENS)('switches the sample map, the page and the way home to another language: %s', async ([, screen], { expect, onTestFinished }) => {
  const page = await open('/demo/?dataset=shopfront&card=payment', { screen }, onTestFinished)
  await page.getByRole('button', { name: 'Close detail drawer' }).click()
  await page.getByRole('button', { name: 'Language: English' }).click()
  await page.getByRole('option', { name: '日本語' }).click()

  await expect.poll(() => page.title()).toBe('featuremap デモ')
  expect(await page.locator('html').getAttribute('lang')).toBe('ja')
  await page.getByText('お支払い').first().waitFor()

  await page.goto(`${site}/demo/?dataset=shopfront`)
  await page.getByRole('button', { name: '言語: 日本語' }).waitFor()
})
