import { mkdtemp } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, it, type TestContext } from 'vitest'
import { makeSampleShop } from '../../../tools/viewer-map/sample/shop.mjs'
import { parseViewerChecksOptions } from '../src/checks.js'
import { startDevServer } from '../src/dev-server.js'

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const CARDS_WITH_PROBLEMS = 2

let browser: Browser
let viewer: Awaited<ReturnType<typeof startDevServer>>

beforeAll(async () => {
  const shop = path.join(await mkdtemp(path.join(os.tmpdir(), 'featuremap-checks-e2e-')), 'shop')
  const { map } = await makeSampleShop(shop)
  const values = { reader: false, checks: ['checks.json'], repo: '.', ignore: [], shared: [] }
  const checks = await parseViewerChecksOptions(values, map, { command: 'dev', cwd: shop })
  viewer = await startDevServer({ target: map, port: 0, portExplicit: true, host: '127.0.0.1', checks })
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  await viewer?.close()
})

async function open(search: string, screen: BrowserContextOptions, onTestFinished: TestContext['onTestFinished']): Promise<Page> {
  const context = await browser.newContext({ ...screen, reducedMotion: 'reduce' })
  onTestFinished(() => context.close())
  const page = await context.newPage()
  await page.goto(`${viewer.url}/${search}`)
  await page.locator('[data-check-mark]').first().waitFor({ state: 'attached' })
  return page
}

const nodes = (page: Page) => page.locator('[data-canvas-node]')

it.concurrent('filters, opens a card and reads an earlier result with the keyboard alone', async ({ expect, onTestFinished }) => {
  const page = await open('', DESKTOP, onTestFinished)
  await page.getByRole('button', { name: /문제 있는 화면만/ }).focus()
  await page.keyboard.press('Space')
  await expect.poll(() => nodes(page).count()).toBe(CARDS_WITH_PROBLEMS)

  await nodes(page).filter({ hasText: '결제' }).last().focus()
  await page.keyboard.press('Enter')
  const earlier = page.getByRole('dialog').getByRole('button', { name: /버전 1의 결과/ })
  await earlier.waitFor()
  for (let presses = 0; presses < 10 && !(await earlier.evaluate((element) => element === document.activeElement)); presses++) await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')

  await expect.poll(() => earlier.getAttribute('aria-expanded')).toBe('true')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
})

it.concurrent('fits a phone, with the filter in the side menu', async ({ expect, onTestFinished }) => {
  const page = await open('', PHONE, onTestFinished)
  await page.getByRole('button', { name: '사이드바 열기' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: /문제 있는 화면만/ }).tap()
  await expect.poll(() => nodes(page).count()).toBe(CARDS_WITH_PROBLEMS)

  await page.goto(`${viewer.url}/?card=payment`)
  const section = page.getByTestId('card-checks')
  await section.waitFor()
  const widest = await section.evaluate((element) => Math.max(...[...element.querySelectorAll('*')].map((child) => child.getBoundingClientRect().right)))

  expect(widest).toBeLessThanOrEqual(PHONE.viewport.width)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.viewport.width)
})

it.concurrent('keeps every row of a canvas card inside the card', async ({ expect, onTestFinished }) => {
  const page = await open('', DESKTOP, onTestFinished)

  const overflowing = await nodes(page).evaluateAll((cards) =>
    cards.filter((card) => card.scrollHeight > card.clientHeight || card.scrollWidth > card.clientWidth).map((card) => card.textContent),
  )

  expect(overflowing).toEqual([])
})
