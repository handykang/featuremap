import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type BrowserContextOptions, type Locator, type Page } from 'playwright'
import { afterAll, beforeAll, it, type TestContext } from 'vitest'
import { writeReusedMap } from '../../../tools/viewer-map/sample/reused-map.mjs'
import { SAMPLE_MAP } from '../../../tools/viewer-map/sample/shop.mjs'
import { writeSizedMap } from '../../../tools/viewer-map/sample/sized-map.mjs'
import { startDevServer, type DevServer } from '../src/dev-server.js'

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const SCREENS: Array<[string, BrowserContextOptions]> = [['1440', DESKTOP], ['390', PHONE]]
const ZOOMS = [['as it opens', '', 0], ['zoomed in', '+', 2], ['zoomed out', '-', 6]] as const
const ACTION_TIMEOUT_MS = 10_000
const LONG_PRESS_MS = 700

type MapName = 'shop' | 'reused' | 'large'
type Finish = TestContext['onTestFinished']
type Point = { x: number; y: number }
let browser: Browser
let folder: string
let servers: Record<MapName, DevServer>

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-moving-'))
  const serve = (target: string) => startDevServer({ target, port: 0, portExplicit: true, host: '127.0.0.1' })
  const [reusedMap, largeMap] = await Promise.all([writeReusedMap(path.join(folder, 'reused'), { signUpCards: 3 }), writeSizedMap(path.join(folder, 'large'), 60, 'ko')])
  const [shop, reused, large] = await Promise.all([serve(SAMPLE_MAP), serve(reusedMap), serve(largeMap)])
  servers = { shop, reused, large }
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  await Promise.all(Object.values(servers ?? {}).map((server) => server.close()))
  await rm(folder, { recursive: true, force: true })
})

async function open(map: MapName, screen: BrowserContextOptions, onTestFinished: Finish, query = ''): Promise<Page> {
  const context = await browser.newContext({ ...screen, reducedMotion: 'reduce' })
  onTestFinished(() => context.close())
  const page = await context.newPage()
  page.setDefaultTimeout(ACTION_TIMEOUT_MS)
  await page.goto(`${servers[map].url}/${query}`)
  await page.locator('[data-canvas-node]').first().waitFor()
  return page
}

const itemOf = (page: Page, id: string) => page.locator(`[data-item="${id}"]`)
const gripOf = (page: Page, title: string) => page.getByRole('button', { name: `${title} 옮기기`, exact: true })
const resetOf = (page: Page) => page.getByRole('button', { name: /^처음 배치로/ })
const done = (page: Page) => page.getByRole('button', { name: '완료', exact: true })

async function middleOf(target: Locator): Promise<Point> {
  const box = (await target.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const placesOf = (page: Page) =>
  page.locator('.fm-world').evaluate((world) =>
    Object.fromEntries([...world.querySelectorAll<HTMLElement>('[data-item]')].map(({ dataset, style }) => [`${dataset.item}`, [parseFloat(style.left), parseFloat(style.top)]])),
  )

const overlapsOf = (page: Page) =>
  page.locator('[data-item]').evaluateAll((elements) => {
    const boxes = elements.map((element) => element.getBoundingClientRect())
    return boxes.flatMap((a, index) => boxes.slice(index + 1).filter((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length
  })

async function dragBy(page: Page, from: Point, by: Point, beforeDrop: () => Promise<void> = async () => {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + by.x / 2, from.y + by.y / 2, { steps: 4 })
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 4 })
  await beforeDrop()
  await page.mouse.up()
}

async function dragOnto(page: Page, grip: Locator, card: Locator, target: Locator, beforeDrop?: () => Promise<void>) {
  const [start, from, to] = await Promise.all([middleOf(grip), middleOf(card), middleOf(target)])
  await dragBy(page, start, { x: to.x - from.x, y: to.y - from.y }, beforeDrop)
}

async function showGrip(page: Page, id: string, title: string) {
  await itemOf(page, id).hover()
  await gripOf(page, title).waitFor()
  return gripOf(page, title)
}

async function touchOn(page: Page) {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  return {
    longPress: async (at: Point) => {
      await send('touchStart', [at])
      await page.waitForTimeout(LONG_PRESS_MS)
      await send('touchEnd', [])
    },
    drag: async (from: Point, by: Point) => {
      await send('touchStart', [from])
      for (const share of [0.25, 0.5, 0.75, 1]) await send('touchMove', [{ x: from.x + by.x * share, y: from.y + by.y * share }])
      await send('touchEnd', [])
    },
  }
}

it.concurrent.for(ZOOMS)('swaps two cards by the handle, %s, and remembers it after a reload', async ([, key, presses], { expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished, '?flow=order')
  for (let press = 0; press < presses; press += 1) await page.keyboard.press(key)
  const before = await placesOf(page)
  const grip = await showGrip(page, 'cart', '장바구니')
  const box = (await grip.boundingBox())!
  expect([box.width, box.height].map(Math.round)).toEqual([36, 28])

  await dragOnto(page, grip, itemOf(page, 'cart'), itemOf(page, 'payment'), async () => {
    await expect.poll(() => page.locator('[data-move-target="cart"]').count()).toBe(1)
    expect(await page.locator('[data-move-room="payment"]').count()).toBe(1)
  })

  await expect.poll(async () => (await placesOf(page)).cart![0]).toBeGreaterThan(before.cart![0]!)
  const after = await placesOf(page)
  expect(after.payment![0]).toBeLessThan(after.cart![0]!)
  expect(await overlapsOf(page)).toBe(0)
  expect(await resetOf(page).getAttribute('aria-label')).toContain('2장')
  expect(await page.locator('[data-moved-mark]').count()).toBe(2)
  expect(new URL(page.url()).search).toBe('?flow=order')

  await page.reload()
  await page.locator('[data-moved-mark]').first().waitFor()
  expect(await placesOf(page)).toEqual(after)
  await page.goto(`${servers.shop.url}/`)
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(2)
})

it.concurrent('puts a card in a new row above and a new column on the left without moving the others apart', async ({ expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished, '?flow=order')
  for (let press = 0; press < 4; press += 1) await page.keyboard.press('-')
  const before = await placesOf(page)
  const card = (await itemOf(page, 'cart').boundingBox())!
  await dragBy(page, await middleOf(await showGrip(page, 'cart', '장바구니')), { x: -card.width * 1.2, y: -card.height * 1.2 })

  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(1)
  const after = await placesOf(page)
  expect(after.cart![0]).toBeLessThan(after.payment![0]!)
  expect(after.cart![1]).toBeLessThan(after.payment![1]!)
  expect(after['order-done']![0]! - after.payment![0]!).toBeCloseTo(before['order-done']![0]! - before.payment![0]!, 0)
  expect(await overlapsOf(page)).toBe(0)
})

it.concurrent.for(SCREENS)('moves the map, not the card, when the card itself is dragged at %s', async ([width, screen], { expect, onTestFinished }) => {
  const page = await open('shop', screen, onTestFinished)
  const before = await placesOf(page)
  const start = (await itemOf(page, 'cart').boundingBox())!
  const from = await middleOf(itemOf(page, 'cart'))
  if (width === '390') await (await touchOn(page)).drag(from, { x: 60, y: 40 })
  else await dragBy(page, from, { x: 60, y: 40 })

  await expect.poll(async () => (await itemOf(page, 'cart').boundingBox())!.x).toBeCloseTo(start.x + 60, 0)
  expect(await placesOf(page)).toEqual(before)
  expect(await page.getByRole('dialog').count()).toBe(0)
  expect(await resetOf(page).count()).toBe(0)
})

it.concurrent('keeps the card picked and its handle after the details close', async ({ expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished)
  await itemOf(page, 'cart').click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.mouse.move(300, 880)

  await page.waitForTimeout(400)
  expect(await gripOf(page, '장바구니').isVisible()).toBe(true)
  expect(await page.getByRole('button', { name: '여러 장 선택' }).isVisible()).toBe(true)
})

it.concurrent('goes back when Esc is pressed during a drag', async ({ expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished)
  const before = await placesOf(page)
  await dragOnto(page, await showGrip(page, 'cart', '장바구니'), itemOf(page, 'cart'), itemOf(page, 'payment'), async () => {
    await page.locator('[data-move-target]').waitFor()
    await page.keyboard.press('Escape')
  })

  expect(await page.locator('[data-move-target]').count()).toBe(0)
  expect(await placesOf(page)).toEqual(before)
  expect(await resetOf(page).count()).toBe(0)
})

it.concurrent.for(SCREENS)('picks several cards with the button and moves them together at %s', async ([width, screen], { expect, onTestFinished }) => {
  const page = await open('shop', screen, onTestFinished, '?flow=order')
  const isPhone = width === '390'
  const touch = isPhone ? await touchOn(page) : null
  if (touch) await touch.longPress(await middleOf(itemOf(page, 'cart')))
  else {
    await itemOf(page, 'cart').click()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  }
  await page.getByRole('button', { name: '여러 장 선택' }).click()
  await itemOf(page, 'payment').click()
  await itemOf(page, 'receipt').click()
  await itemOf(page, 'receipt').click()
  expect(await page.getByRole('dialog').count()).toBe(0)
  expect(await page.locator('[data-gather-bar]').textContent()).toContain('2장 선택')

  const before = await placesOf(page)
  const gridStep = { x: before['refund-guide']![0]! - before.receipt![0]!, y: before['refund-guide']![1]! - before.receipt![1]! }
  const zoom = (await itemOf(page, 'cart').boundingBox())!.width / (await itemOf(page, 'cart').evaluate((card: HTMLElement) => card.offsetWidth))
  const by = { x: gridStep.x * zoom, y: gridStep.y * zoom }
  const grip = await middleOf(page.getByRole('button', { name: '2장 함께 옮기기' }))
  if (touch) await touch.drag(grip, by)
  else await dragBy(page, grip, by)

  await expect.poll(() => page.locator('[data-gather-bar]').textContent()).toContain('2장 선택')
  await done(page).click()
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(3)
  const after = await placesOf(page)
  const between = (places: typeof before) => [places.payment![0]! - places.cart![0]!, places.payment![1]! - places.cart![1]!].map(Math.sign)
  expect(between(after)).toEqual(between(before))
  expect(await overlapsOf(page)).toBe(0)
})

it.concurrent('picks with Shift, by press and by area, and lets go with Esc or an empty press', async ({ expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished)
  const bar = page.locator('[data-gather-bar]')
  await itemOf(page, 'cart').click({ modifiers: ['Shift'] })
  await itemOf(page, 'payment').click({ modifiers: ['Shift'] })
  expect(await bar.textContent()).toContain('2장 선택')
  await itemOf(page, 'product-list').click()
  expect(await bar.textContent()).toContain('같은 흐름의 카드만')
  expect(await bar.textContent()).toContain('2장 선택')
  await page.keyboard.press('Escape')
  await bar.waitFor({ state: 'detached' })

  const [first, last] = [(await itemOf(page, 'receipt').boundingBox())!, (await itemOf(page, 'refund-guide').boundingBox())!]
  await page.keyboard.down('Shift')
  await dragBy(page, { x: first.x - 60, y: first.y + 30 }, { x: last.x + 40 - first.x + 60, y: 40 })
  await page.keyboard.up('Shift')
  expect(await bar.textContent()).toContain('2장 선택')
  await page.mouse.click(first.x - 80, first.y + 20)
  await bar.waitFor({ state: 'detached' })
})

it.concurrent('puts everything back, undoes it, and only touches the flow in view', async ({ expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished)
  const before = await placesOf(page)
  await dragOnto(page, await showGrip(page, 'cart', '장바구니'), itemOf(page, 'cart'), itemOf(page, 'payment'))
  await page.locator('[data-places-notice="saved"]').getByText('이 브라우저에만 저장했어요').waitFor()
  await dragOnto(page, await showGrip(page, 'product-list', '상품 목록'), itemOf(page, 'product-list'), itemOf(page, 'product-detail'))
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(4)
  const moved = await placesOf(page)

  await resetOf(page).click()
  await expect.poll(() => placesOf(page)).toEqual(before)
  expect(await resetOf(page).count()).toBe(0)
  await page.getByRole('button', { name: '실행 취소' }).click()
  await expect.poll(() => placesOf(page)).toEqual(moved)

  await page.goto(`${servers.shop.url}/?flow=order`)
  await resetOf(page).click()
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(0)
  await page.goto(`${servers.shop.url}/`)
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(2)
})

it.concurrent('shows the original places to someone who opens the shared address', async ({ expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished, '?flow=order')
  const before = await placesOf(page)
  await dragOnto(page, await showGrip(page, 'cart', '장바구니'), itemOf(page, 'cart'), itemOf(page, 'payment'))
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(2)

  const other = await open('shop', DESKTOP, onTestFinished, new URL(page.url()).search)

  expect(await placesOf(other)).toEqual(before)
})

it.concurrent('picks a card with a long press on a phone, without details, and moves it with a finger', async ({ expect, onTestFinished }) => {
  const page = await open('shop', PHONE, onTestFinished, '?flow=order')
  const touch = await touchOn(page)
  await touch.longPress(await middleOf(itemOf(page, 'cart')))
  const grip = gripOf(page, '장바구니')
  await grip.waitFor()
  expect(await page.getByRole('dialog').count()).toBe(0)
  const touchSize = await grip.evaluate((button) => {
    const { width, height } = getComputedStyle(button, '::before')
    return [parseFloat(width), parseFloat(height)]
  })
  expect(Math.min(...touchSize)).toBeGreaterThanOrEqual(43.9)

  const [card, target] = await Promise.all([middleOf(itemOf(page, 'cart')), middleOf(itemOf(page, 'payment'))])
  await touch.drag(await middleOf(grip), { x: target.x - card.x, y: target.y - card.y })

  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(2)
  const after = await placesOf(page)
  expect(after.cart![1]).toBeGreaterThan(after.payment![1]!)
  expect(await overlapsOf(page)).toBe(0)
})

it.concurrent.for(SCREENS)('moves a card from the keyboard at %s', async ([, screen], { expect, onTestFinished }) => {
  const page = await open('shop', screen, onTestFinished, '?flow=order')
  const before = await placesOf(page)
  await page.keyboard.press('ArrowRight')
  const grip = gripOf(page, '장바구니')
  await grip.focus()
  await page.keyboard.press('Enter')
  await page.locator('[data-move-target="cart"]').waitFor()
  await page.keyboard.press(screen === PHONE ? 'ArrowDown' : 'ArrowRight')
  await page.getByRole('status').filter({ hasText: '결제 카드가 빈자리로 옮겨 가요' }).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('[data-move-target]').waitFor({ state: 'detached' })
  expect(await placesOf(page)).toEqual(before)

  await page.keyboard.press('Space')
  await page.locator('[data-move-target="cart"]').waitFor()
  await page.keyboard.press(screen === PHONE ? 'ArrowDown' : 'ArrowRight')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(2)
  expect(await grip.evaluate((button) => button === document.activeElement)).toBe(true)
  expect(await placesOf(page)).not.toEqual(before)
})

it.concurrent('moves a reused flow as one piece', async ({ expect, onTestFinished }) => {
  const page = await open('reused', DESKTOP, onTestFinished, '?flow=order')
  await itemOf(page, 'join').hover({ position: { x: 60, y: 6 } })
  const [bundle, target] = [(await itemOf(page, 'join').boundingBox())!, (await itemOf(page, 'order-done').boundingBox())!]
  await dragBy(page, await middleOf(gripOf(page, '회원가입')), { x: target.x - bundle.x, y: 0 })

  await expect.poll(() => page.locator('[data-reused-flow="join"] [data-moved-mark]').count()).toBe(1)
  expect(await page.locator('[data-reused-flow="join"] [data-reused-card]').count()).toBe(3)
  expect(await overlapsOf(page)).toBe(0)
})

it.concurrent('leaves the other cards of a large map untouched while one is dragged', async ({ expect, onTestFinished }) => {
  const page = await open('large', DESKTOP, onTestFinished)
  const grip = await middleOf(await showGrip(page, 'f0-c1', '책 찾기'))
  await page.mouse.move(grip.x, grip.y)
  await page.mouse.down()
  await page.mouse.move(grip.x + 20, grip.y + 20, { steps: 3 })
  await page.locator('[data-move-target]').waitFor()
  await page.evaluate(() => {
    const seen = { changes: 0 }
    Object.assign(window, { seen })
    const observer = new MutationObserver((changes) => {
      seen.changes += changes.filter(({ target }) => (target as Element).closest?.('[data-item]:not([data-item="f0-c1"])')).length
    })
    observer.observe(document.querySelector('.fm-world')!, { attributes: true, childList: true, subtree: true })
  })
  await page.mouse.move(grip.x + 420, grip.y + 160, { steps: 30 })
  const changes = await page.evaluate(() => (window as unknown as { seen: { changes: number } }).seen.changes)
  await page.mouse.up()

  expect(changes).toBe(0)
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBeGreaterThan(0)
  expect(await overlapsOf(page)).toBe(0)
})

it.concurrent('follows the pointer past the edge of the screen', async ({ expect, onTestFinished }) => {
  const page = await open('large', DESKTOP, onTestFinished, '?flow=f0')
  for (let press = 0; press < 5; press += 1) await page.keyboard.press('+')
  const id = await page.locator('[data-item]').evaluateAll((cards) => {
    const inside = cards.find((card) => {
      const { left, right, top, bottom } = card.getBoundingClientRect()
      return left > 300 && right < 1400 && top > 130 && bottom < 880
    })
    return (inside as HTMLElement).dataset.item!
  })
  await itemOf(page, id).hover()
  const grip = await middleOf(page.locator(`[data-grip="${id}"] button`))
  const still = page.locator('[data-item="f0-c0"]')
  const start = (await still.boundingBox())!
  await page.mouse.move(grip.x, grip.y)
  await page.mouse.down()
  await page.mouse.move(1430, grip.y, { steps: 6 })
  await expect.poll(async () => (await still.boundingBox())!.x).toBeLessThan(start.x - 100)
  await page.mouse.up()
})

it.concurrent('has no handle while cards are picked for a storyline', async ({ expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished)
  await page.keyboard.press('s')
  await itemOf(page, 'cart').hover()
  await page.waitForTimeout(300)
  expect(await page.locator('[data-grip]').count()).toBe(0)
  await itemOf(page, 'cart').click()

  expect(await page.locator('[data-gather-bar]').count()).toBe(0)
  expect(await page.locator('[data-story-number="1"]').count()).toBeGreaterThan(0)
})

it.concurrent('picks moved cards for a storyline and saves it, without moving them again', async ({ expect, onTestFinished }) => {
  const page = await open('shop', DESKTOP, onTestFinished, '?flow=order')
  await dragOnto(page, await showGrip(page, 'cart', '장바구니'), itemOf(page, 'cart'), itemOf(page, 'payment'))
  await expect.poll(() => page.locator('[data-moved-mark]').count()).toBe(2)
  const moved = await placesOf(page)

  await page.keyboard.press('s')
  await itemOf(page, 'cart').click()
  await itemOf(page, 'payment').click()
  await page.getByRole('button', { name: '미리보기', exact: true }).click()
  await page.getByRole('tab', { name: '순서대로' }).click()
  await page.locator('canvas[data-film-state="ready"]').waitFor()
  const scenes = await page.getByRole('button', { name: /번째 화면/ }).evaluateAll((bars) => bars.map((bar) => bar.getAttribute('aria-label')))
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'GIF 저장' }).click()])
  await page.getByRole('button', { name: '미리보기 닫기' }).click()

  expect(scenes).toEqual([expect.stringContaining('장바구니'), expect.stringContaining('결제')])
  expect(download.suggestedFilename()).toMatch(/storyline\.gif$/)
  expect(await placesOf(page)).toEqual(moved)
})
