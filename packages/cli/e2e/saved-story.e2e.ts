import path from 'node:path'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, expect, it, type TestContext } from 'vitest'
import { startDevServer } from '../src/dev-server.js'

const SAMPLE = path.resolve(import.meta.dirname, '../../../tools/viewer-map/sample/featuremap.json')
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const FIRST_ORDER = ['상품 목록', '상품 상세', '상품 목록', '장바구니', '결제', '주문 완료']

type DevServer = Awaited<ReturnType<typeof startDevServer>>
let browser: Browser
let viewer: DevServer
let reader: DevServer

beforeAll(async () => {
  const options = { target: SAMPLE, port: 0, portExplicit: true, host: '127.0.0.1' }
  ;[viewer, reader] = await Promise.all([startDevServer(options), startDevServer({ ...options, reader: { theme: 'light' } })])
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  await Promise.all([viewer?.close(), reader?.close()])
})

async function open(url: string, screen: BrowserContextOptions, onTestFinished: TestContext['onTestFinished']): Promise<Page> {
  const context = await browser.newContext(screen)
  onTestFinished(() => context.close())
  const page = await context.newPage()
  await page.goto(url)
  return page
}

const paramsOf = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams)
const steps = (page: Page) => page.locator('[data-step-number]')

it.concurrent('opens the original card from its second place and comes back to that place after a refresh', async ({ expect, onTestFinished }) => {
  const page = await open(viewer.url, DESKTOP, onTestFinished)
  await page.getByRole('tab', { name: '스토리라인' }).click()
  await page.getByRole('button', { name: /첫 주문/ }).click()
  await expect.poll(() => steps(page).count()).toBe(6)

  await page.locator('[data-canvas-node]').nth(2).click()
  await page.getByRole('dialog').waitFor()
  expect(paramsOf(page)).toEqual({ storyline: 'first-order', card: 'product-list', step: '3' })

  await page.reload()
  await page.getByRole('dialog').waitFor()
  await expect.poll(() => page.locator('[data-canvas-node]').nth(2).getAttribute('aria-current')).toBe('true')
  expect(paramsOf(page)).toEqual({ storyline: 'first-order', card: 'product-list', step: '3' })
})

it.concurrent('lets a phone reader choose a storyline and go through it in order', async ({ expect, onTestFinished }) => {
  const page = await open(reader.url, PHONE, onTestFinished)
  await page.getByRole('button', { name: /^위치/ }).tap()
  await page.getByRole('menuitemradio', { name: /첫 주문/ }).tap()
  await expect.poll(() => steps(page).count()).toBe(6)

  await page.getByRole('button', { name: '순서대로 보기' }).tap()
  const heading = page.getByRole('dialog').getByRole('heading', { level: 2 })
  for (const [index, title] of FIRST_ORDER.entries()) {
    await expect.poll(() => page.getByTestId('reader-position').textContent()).toBe(`${index + 1} / 6`)
    expect(await heading.textContent()).toBe(title)
    if (index < FIRST_ORDER.length - 1) await page.getByRole('button', { name: '다음', exact: true }).tap()
  }

  expect(paramsOf(page)).toEqual({ storyline: 'first-order', card: 'order-done', step: '6' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

it.concurrent('keeps every button of a phone viewer reachable while a storyline is shown', async ({ expect, onTestFinished }) => {
  const page = await open(`${viewer.url}/?storyline=first-order`, PHONE, onTestFinished)
  await expect.poll(() => steps(page).count()).toBe(6)

  for (const name of ['스토리라인', '스토리라인 미리보기', '전체 보기']) {
    await page.getByRole('button', { name, exact: true }).click({ trial: true, timeout: 3000 })
  }
  await page.getByRole('button', { name: '스토리라인 미리보기' }).tap()

  await page.getByRole('dialog', { name: '스토리라인 미리보기' }).locator('canvas[data-story-state="ready"]').waitFor()
  expect(paramsOf(page)).toMatchObject({ storyline: 'first-order', storylineview: '1' })
})
