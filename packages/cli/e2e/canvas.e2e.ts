import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, it, type TestContext } from 'vitest'
import { makeSampleShop } from '../../../tools/viewer-map/sample/shop.mjs'
import { parseViewerChecksOptions } from '../src/checks.js'
import { startDevServer } from '../src/dev-server.js'

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const LONG_TITLE = 'Choosing a payment type and applying gift coupons'
const SCREENS: Array<[string, BrowserContextOptions]> = [['1440', DESKTOP], ['390', PHONE]]

type DevServer = Awaited<ReturnType<typeof startDevServer>>
let browser: Browser
let plain: DevServer
let withChecks: DevServer
let english: DevServer

beforeAll(async () => {
  const shop = path.join(await mkdtemp(path.join(os.tmpdir(), 'featuremap-canvas-e2e-')), 'shop')
  const { map } = await makeSampleShop(shop)
  const values = { reader: false, checks: ['checks.json'], repo: '.', ignore: [], shared: [] }
  const checks = await parseViewerChecksOptions(values, map, { command: 'dev', cwd: shop })
  const { meta, flows, ...rest } = JSON.parse(await readFile(map, 'utf8'))
  const longFlows = flows.map((flow: { cards: object[] }) => ({ ...flow, cards: flow.cards.map((card) => ({ ...card, title: LONG_TITLE })) }))
  const englishFolder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-canvas-e2e-en-'))
  await cp(path.dirname(map), englishFolder, { recursive: true })
  const englishMap = path.join(englishFolder, path.basename(map))
  await writeFile(englishMap, JSON.stringify({ ...rest, meta: { ...meta, lang: 'en' }, flows: longFlows }))
  const server = { target: map, port: 0, portExplicit: true, host: '127.0.0.1' }
  ;[plain, withChecks, english] = await Promise.all([
    startDevServer(server),
    startDevServer({ ...server, checks }),
    startDevServer({ ...server, target: englishMap, checks }),
  ])
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  await Promise.all([plain?.close(), withChecks?.close(), english?.close()])
})

async function open(url: string, screen: BrowserContextOptions, onTestFinished: TestContext['onTestFinished']): Promise<Page> {
  const context = await browser.newContext({ ...screen, reducedMotion: 'reduce' })
  onTestFinished(() => context.close())
  const page = await context.newPage()
  await page.goto(url)
  await page.locator('[data-canvas-node]').first().waitFor()
  return page
}

const cardOf = (page: Page, title: string) => page.locator('[data-canvas-node]').filter({ has: page.getByText(title, { exact: true }) })
const boxesOf = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect()
      return { left, top, right, bottom }
    }),
  )

type Box = Awaited<ReturnType<typeof boxesOf>>[number]
const doOverlap = (a: Box, b: Box) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1

it.concurrent.for(SCREENS)('keeps cards, line labels and flow names apart at %s', async ([, screen], { expect, onTestFinished }) => {
  const page = await open(withChecks.url, screen, onTestFinished)
  const [cards, labels, flows] = await Promise.all([boxesOf(page, '[data-canvas-node]'), boxesOf(page, '[data-edge-label]'), boxesOf(page, '[data-flow-name]')])

  expect(cards).toHaveLength(9)
  expect(cards.flatMap((card, index) => cards.slice(index + 1).filter((other) => doOverlap(card, other)))).toEqual([])
  expect([...labels, ...flows].filter((label) => cards.some((card) => doOverlap(label, card)))).toEqual([])
})

it.concurrent('never cuts off the title of the chosen card, near or far', async ({ expect, onTestFinished }) => {
  const page = await open(withChecks.url, DESKTOP, onTestFinished)
  await page.keyboard.press('ArrowRight')
  const title = page.locator('[data-canvas-node] .fm-face [class*="-top-1"]').first()
  await title.waitFor()
  const roomAbove = () =>
    title.evaluate((element) => {
      const face = element.closest<HTMLElement>('.fm-face')!
      const scale = face.getBoundingClientRect().width / face.offsetWidth
      const painted = face.getBoundingClientRect().top - Number.parseFloat(getComputedStyle(face).overflowClipMargin) * scale
      return element.getBoundingClientRect().top - painted
    })
  const rooms: number[] = []
  for (let step = 0; step < 8; step += 1) {
    rooms.push(await roomAbove())
    await page.keyboard.press('-')
    await page.waitForTimeout(100)
  }

  expect(Math.min(...rooms)).toBeGreaterThanOrEqual(0)
})

it.concurrent.for(SCREENS)('keeps the text and the picture inside each card at %s', async ([, screen], { expect, onTestFinished }) => {
  const page = await open(withChecks.url, screen, onTestFinished)
  const outside = await page.locator('[data-canvas-node]').evaluateAll((cards) =>
    cards.flatMap((card) => {
      const box = card.getBoundingClientRect()
      const parts = [...card.querySelectorAll('[data-card-title], [data-start-card], [data-card-problem], [data-card-screen], [data-no-image]')]
      return parts
        .map((part) => ({ part, own: part.getBoundingClientRect() }))
        .filter(({ own }) => own.width > 0 && (own.left < box.left || own.right > box.right || own.top < box.top || own.bottom > box.bottom))
        .map(({ part }) => `${card.textContent}: ${part.outerHTML.slice(0, 60)}`)
    }),
  )

  expect(outside).toEqual([])
})

it.concurrent.for(SCREENS)('leaves no card behind the bars at the bottom at %s', async ([, screen], { expect, onTestFinished }) => {
  const page = await open(plain.url, screen, onTestFinished)
  const [cards, bars] = await Promise.all([
    boxesOf(page, '[data-canvas-node]'),
    page.getByRole('button', { name: /^(캔버스|전체 보기)$/ }).or(page.getByRole('tab', { name: '캔버스' })).evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top)),
  ])

  expect(bars.length).toBeGreaterThanOrEqual(2)
  expect(Math.max(...cards.map(({ bottom }) => bottom))).toBeLessThanOrEqual(Math.min(...bars))
})

it.concurrent('puts the flow from top to bottom on a phone and from left to right on a desktop', async ({ expect, onTestFinished }) => {
  const [desktop, phone] = await Promise.all([open(plain.url, DESKTOP, onTestFinished), open(plain.url, PHONE, onTestFinished)])
  const placesOf = (page: Page) => Promise.all([cardOf(page, '장바구니').boundingBox(), cardOf(page, '결제').boundingBox()])
  const [[cart, payment], [phoneCart, phonePayment]] = await Promise.all([placesOf(desktop), placesOf(phone)])

  expect(payment!.x).toBeGreaterThan(cart!.x + cart!.width)
  expect(payment!.y).toBeCloseTo(cart!.y)
  expect(phonePayment!.y).toBeGreaterThan(phoneCart!.y + phoneCart!.height)
  expect(phonePayment!.x).toBeCloseTo(phoneCart!.x)
})

it.concurrent('counts the checks up close, and only marks a problem with a shape when it is small', async ({ expect, onTestFinished }) => {
  const page = await open(withChecks.url, DESKTOP, onTestFinished)
  const count = cardOf(page, '결제').locator('[data-check-mark="failed"]')
  const problem = cardOf(page, '결제').locator('[data-card-problem="failed"]')
  const widthOf = async (target: typeof count) => (await target.boundingBox())?.width ?? 0
  expect(await widthOf(count)).toBeGreaterThan(15)
  expect(await problem.isVisible()).toBe(false)

  for (let step = 0; step < 3; step += 1) await page.keyboard.press('-')

  expect(await problem.isVisible()).toBe(true)
  expect(await widthOf(problem)).toBeGreaterThanOrEqual(12)
  expect(await cardOf(page, '상품 상세').locator('[data-card-problem]').count()).toBe(0)
})

it.concurrent('reads the same words to a screen reader when the map is small', async ({ expect, onTestFinished }) => {
  const page = await open(withChecks.url, DESKTOP, onTestFinished)
  await cardOf(page, '영수증').getByText('이미지를 불러오지 못함').waitFor()
  const wordsOf = () => page.locator('.fm-world').ariaSnapshot()
  const before = await wordsOf()
  expect(before).toContain('A1')

  for (let step = 0; step < 6; step += 1) await page.keyboard.press('-')
  expect(await page.locator('.fm-world[data-small]').count()).toBe(1)

  expect(await wordsOf()).toBe(before)
})

it.concurrent('keeps the picture still while a card is hovered and picked from the keyboard', async ({ expect, onTestFinished }) => {
  const page = await open(withChecks.url, DESKTOP, onTestFinished)
  const picture = cardOf(page, '결제').locator('[data-card-screen]')
  const sizeOf = () => picture.evaluate((image: HTMLElement) => [image.offsetWidth, image.offsetHeight, image.offsetTop])
  const before = await sizeOf()

  await cardOf(page, '결제').hover()
  expect(await sizeOf()).toEqual(before)
  for (let step = 0; step < 5; step += 1) await page.keyboard.press('ArrowRight')
  await expect.poll(() => cardOf(page, '결제').getAttribute('aria-current')).toBe('true')

  expect(await sizeOf()).toEqual(before)
  expect(await page.locator('[data-canvas-node][data-unlinked]').count()).toBe(6)
  expect(await page.locator('path[data-linked]').count()).toBe(2)
})

it.concurrent.for(
  SCREENS.flatMap(([width, screen]) => (['plain', 'withChecks', 'english'] as const).map((map) => [width, map, screen] as const)),
)('keeps the badges of a picked card clear of its title and picture at %s, %s', async ([, map, screen], { expect, onTestFinished }) => {
  const { url } = { plain, withChecks, english }[map]
  const page = await open(url, screen, onTestFinished)
  const spacesOf = () =>
    page.locator('.fm-world').evaluate((world: HTMLElement) => {
      const zoom = world.getBoundingClientRect().width / world.offsetWidth
      const card = world.querySelector('[data-canvas-node][aria-current]')!
      const boxOf = (selector: string) => card.querySelector(selector)?.getBoundingClientRect()
      const parts = [...card.querySelectorAll('[data-card-details] span')].map((part) => part.getBoundingClientRect())
      const [title, picture] = [boxOf('[data-card-title]')!, boxOf('[data-card-screen], [data-no-image]')]
      const isPictureBelow = picture !== undefined && picture.top > title.top
      return {
        level: world.dataset.zoom,
        above: (Math.min(...parts.map(({ top }) => top)) - title.bottom) / zoom,
        below: isPictureBelow ? (picture.top - Math.max(...parts.map(({ bottom }) => bottom))) / zoom : Infinity,
        title: (title.top - card.getBoundingClientRect().top) / zoom,
      }
    })

  for (let card = 0; card < 5; card += 1) {
    await page.keyboard.press('ArrowRight')
    for (const level of ['near', 'mid']) {
      for (let step = 0; step < 20 && (await spacesOf()).level !== level; step += 1) await page.keyboard.press('-')
      const { above, below, title } = await spacesOf()
      expect(above).toBeGreaterThanOrEqual(level === 'near' ? 5.9 : 3.9)
      expect(below).toBeGreaterThanOrEqual(2.5)
      expect(title).toBeGreaterThanOrEqual(3.5)
    }
  }
})

it.concurrent('never puts the minimap on a card by itself', async ({ expect, onTestFinished }) => {
  const page = await open(plain.url, DESKTOP, onTestFinished)
  expect(await page.getByTestId('canvas-minimap').count()).toBe(0)

  for (let step = 0; step < 6; step += 1) {
    await page.keyboard.press('+')
    const [minimap] = await boxesOf(page, '[data-canvas-ui]:has(> [data-testid="canvas-minimap"])')
    const cards = await boxesOf(page, '[data-canvas-node]')
    expect(minimap && cards.some((card) => doOverlap(card, minimap))).toBeFalsy()
  }

  await page.getByRole('button', { name: '미니맵 펼치기' }).click()
  expect(await page.getByTestId('canvas-minimap').isVisible()).toBe(true)
})
