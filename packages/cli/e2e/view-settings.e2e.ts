import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, describe, it, type TestContext } from 'vitest'
import { SAMPLE_MAP } from '../../../tools/viewer-map/sample/shop.mjs'
import { writeSizedMap } from '../../../tools/viewer-map/sample/sized-map.mjs'
import { writeTranslatedMap } from '../../../tools/viewer-map/sample/translated-map.mjs'
import { startDevServer, type DevServer, type DevServerOptions } from '../src/dev-server.js'

const PHOTOS = path.resolve(import.meta.dirname, '../../../examples/photosorter')
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const SCREENS: Array<[string, BrowserContextOptions]> = [['1440', DESKTOP], ['390', PHONE]]
const THEMES = [['밝게', false], ['어둡게', true]] as const
const ACTION_TIMEOUT_MS = 10_000
const HALF_PIXEL = 0.5
const SLIDER_THUMB = 20

type ServerName = 'shop' | 'large' | 'translated' | 'reader' | 'photos' | 'phoneOnly'
type Finish = TestContext['onTestFinished']
let browser: Browser
let folder: string
let servers: Record<ServerName, DevServer>

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-settings-'))
  const serve = (target: string, reader?: DevServerOptions['reader']) => startDevServer({ target, port: 0, portExplicit: true, host: '127.0.0.1', reader })
  const [largeMap, translatedMap] = await Promise.all([writeSizedMap(path.join(folder, 'large'), 60, 'ko'), writeTranslatedMap(path.join(folder, 'translated'))])
  const [shop, large, translated, reader, photos, phoneOnly] = await Promise.all([serve(SAMPLE_MAP), serve(largeMap), serve(translatedMap), serve(SAMPLE_MAP, { theme: 'light' }), serve(PHOTOS), serve(await writePhoneOnlyMap())])
  servers = { shop, large, translated, reader, photos, phoneOnly }
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  await Promise.all(Object.values(servers ?? {}).map((server) => server.close()))
  await rm(folder, { recursive: true, force: true })
})

async function writePhoneOnlyMap(): Promise<string> {
  const map = JSON.parse(await readFile(SAMPLE_MAP, 'utf8')) as { flows: Array<{ cards: Array<{ views?: Record<string, unknown> }> }> }
  for (const card of map.flows.flatMap((flow) => flow.cards)) delete card.views?.web
  const file = path.join(folder, 'phone-only', 'featuremap.json')
  await mkdir(path.dirname(file))
  await writeFile(file, JSON.stringify(map))
  return file
}

async function newBrowser(onTestFinished: Finish, options: BrowserContextOptions = DESKTOP): Promise<BrowserContext> {
  const context = await browser.newContext(options)
  context.setDefaultTimeout(ACTION_TIMEOUT_MS)
  onTestFinished(() => context.close())
  return context
}

async function open(context: BrowserContext, address: string): Promise<Page> {
  const page = await context.newPage()
  await page.goto(address)
  await page.locator('[data-canvas-node], [data-view-mode-toggle], main').first().waitFor()
  return page
}

const panelOf = (page: Page) => page.getByRole('dialog', { name: '보기 설정' })
const sizeOf = (page: Page) => page.getByRole('slider', { name: '이미지 크기' })
const SLIDER_STOP: Record<string, string> = { '50': '0', '100': '10', '150': '15', '200': '20', '400': '30' }
const setSize = (page: Page, percent: string) => sizeOf(page).fill(SLIDER_STOP[percent]!)
const openPanel = async (page: Page) => {
  await page.getByRole('button', { name: '보기 설정', exact: true }).click()
  await panelOf(page).waitFor()
}

const pictureOf = (page: Page) =>
  page.locator('.fm-world').evaluate((world) => ({
    zoom: new DOMMatrix(getComputedStyle(world).transform).a,
    cards: [...world.querySelectorAll<HTMLElement>('[data-item]')].map(({ dataset, style }) => [dataset.item, style.left, style.top, style.width, style.height].join(' ')),
  }))

const overlapsOf = (page: Page) =>
  page.locator('[data-item]').evaluateAll((elements) => {
    const boxes = elements.map((element) => element.getBoundingClientRect())
    return boxes.flatMap((a, index) => boxes.slice(index + 1).filter((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length
  })

const middleCardOf = (page: Page) =>
  page.locator('[data-canvas-node]').evaluateAll((cards) => {
    const stage = document.querySelector('.fm-world')!.parentElement!.getBoundingClientRect()
    const middle = { x: stage.left + stage.width / 2, y: stage.top + stage.height / 2 }
    const distances = cards.map((card) => {
      const box = card.getBoundingClientRect()
      const aside = Math.max(box.left - middle.x, 0, middle.x - box.right)
      const below = Math.max(box.top - middle.y, 0, middle.y - box.bottom)
      return { id: card.getAttribute('data-canvas-node'), distance: Math.hypot(aside, below) }
    })
    return distances.sort((a, b) => a.distance - b.distance)[0]!.id
  })

describe.concurrent('view settings', () => {
  for (const [width, screen] of SCREENS) {
    it.for(THEMES)(`stay after a reload at ${width}, %s`, async ([theme, isDark], { expect, onTestFinished }) => {
      const page = await open(await newBrowser(onTestFinished, screen), servers.shop.url)
      await openPanel(page)
      await setSize(page, '150')
      await panelOf(page).getByRole('tab', { name: theme }).click()
      await page.getByRole('switch', { name: '화면 번호' }).click()
      const before = await pictureOf(page)

      await page.reload()
      await page.locator('[data-canvas-node]').first().waitFor()

      expect((await pictureOf(page)).cards).toEqual(before.cards)
      expect(await page.locator('[data-featuremap-viewer]').evaluate((viewer) => viewer.closest('.dark') !== null)).toBe(isDark)
      await openPanel(page)
      expect(await sizeOf(page).getAttribute('aria-valuetext')).toBe('150%')
      expect(await page.getByRole('switch', { name: '화면 번호' }).isChecked()).toBe(false)
    })

    it(`keep the zoom and the card in the middle without overlaps at ${width}`, async ({ expect, onTestFinished }) => {
      const page = await open(await newBrowser(onTestFinished, screen), servers.large.url)
      await openPanel(page)
      const [before, middle] = [await pictureOf(page), await middleCardOf(page)]

      for (const percent of ['50', '200', '400']) {
        await setSize(page, percent)
        expect([(await pictureOf(page)).zoom, await middleCardOf(page), await overlapsOf(page)]).toEqual([before.zoom, middle, 0])
      }
      await setSize(page, '100')
      expect(await pictureOf(page)).toEqual(before)
    })

    it(`fit the screen and scroll to the last control at ${width}`, async ({ expect, onTestFinished }) => {
      const page = await open(await newBrowser(onTestFinished, screen), servers.translated.url)
      await openPanel(page)
      const last = panelOf(page).getByRole('button', { name: /^언어: / })
      await last.scrollIntoViewIfNeeded()
      const [panel, control] = [(await panelOf(page).boundingBox())!, (await last.boundingBox())!]

      expect(panel.x).toBeGreaterThanOrEqual(0)
      expect(panel.x + panel.width).toBeLessThanOrEqual(Number(width))
      expect(panel.y + panel.height).toBeLessThanOrEqual(screen.viewport!.height)
      expect(control.y + control.height).toBeLessThanOrEqual(panel.y + panel.height)
    })
  }

  for (const [width, screen] of SCREENS) {
    it.for(['50', '400'])(`come back to a card after moving far away at ${width}, %s%`, async (percent, { expect, onTestFinished }) => {
      const page = await open(await newBrowser(onTestFinished, { ...screen, reducedMotion: 'reduce' }), servers.shop.url)
      await openPanel(page)
      await setSize(page, percent)
      await page.keyboard.press('Escape')
      const cardsOnScreen = () =>
        page.locator('[data-canvas-node]').evaluateAll(
          (cards) =>
            cards.filter((card) => {
              const { left, right, top, bottom } = card.getBoundingClientRect()
              return right > 0 && left < innerWidth && bottom > 0 && top < innerHeight
            }).length,
        )
      const moveFarAway = async () => {
        await page.locator('.fm-world').evaluate((world) => world.parentElement!.dispatchEvent(new WheelEvent('wheel', { deltaX: -9000, deltaY: -9000, bubbles: true, cancelable: true })))
        await expect.poll(cardsOnScreen).toBe(0)
      }

      for (const name of ['다음 화면', '전체 보기']) {
        await moveFarAway()
        await page.getByRole('button', { name, exact: true }).first().click()
        await expect.poll(cardsOnScreen).toBeGreaterThan(0)
      }
    })
  }

  it.for(['50', '100', '200', '400'])('open a phone reader with the top of the first card on the screen, %s%', async (percent, { expect, onTestFinished }) => {
    const page = await open(await newBrowser(onTestFinished, PHONE), `${servers.reader.url}/?view=canvas`)
    await openPanel(page)
    await setSize(page, percent)
    await page.reload()
    const card = (await page.locator('[data-canvas-node]').first().boundingBox())!
    const header = (await page.locator('header').first().boundingBox())!
    expect(card.x).toBeGreaterThanOrEqual(0)
    expect(card.y).toBeGreaterThanOrEqual(header.y + header.height)
    expect(card.y).toBeLessThan(PHONE.viewport.height / 2)
  })

  for (const [width, screen] of SCREENS) {
    it.for(['50', '200', '400'])(`open with the first card on the screen at ${width}, %s%`, async (percent, { expect, onTestFinished }) => {
      const page = await open(await newBrowser(onTestFinished, screen), servers.photos.url)
      await openPanel(page)
      await setSize(page, percent)
      await page.reload()
      const { left, top } = await page.locator('[data-canvas-node]').first().evaluate((card) => {
        const box = card.getBoundingClientRect()
        const stage = document.querySelector('.fm-world')!.parentElement!.getBoundingClientRect()
        return { left: (box.left - stage.left) / stage.width, top: (box.top - stage.top) / stage.height }
      })
      expect([left >= 0, left < 0.5, top >= 0, top < 0.5]).toEqual([true, true, true, true])
    })
  }

  for (const [width, screen] of SCREENS) {
    it(`keep the words of a card without an image inside its frame at ${width}`, async ({ expect, onTestFinished }) => {
      const page = await open(await newBrowser(onTestFinished, { ...screen, reducedMotion: 'reduce' }), servers.phoneOnly.url)
      await openPanel(page)
      await setSize(page, '50')
      await page.keyboard.press('Escape')
      const spilled = () =>
        page.locator('[data-item] [data-no-image], [data-item] [data-image-failed]').evaluateAll((frames) =>
          frames.flatMap((frame) => {
            const box = frame.getBoundingClientRect()
            const parts = [...frame.children].map((part) => part.getBoundingClientRect()).filter(({ width }) => width > 1)
            return parts.some(({ top, bottom }) => top < box.top - 1 || bottom > box.bottom + 1) ? [frame.textContent] : []
          }),
        )
      for (const key of ['+', '+', '+', '-', '-', '-', '-', '-', '-', '-', '-', '-']) {
        expect(await spilled()).toEqual([])
        await page.keyboard.press(key)
      }
    })
  }

  it('stop at the usual size when the slider is dragged near it', async ({ expect, onTestFinished }) => {
    const page = await open(await newBrowser(onTestFinished), servers.shop.url)
    await openPanel(page)
    const box = (await sizeOf(page).boundingBox())!
    const dragTo = (share: number) => page.mouse.move(box.x + SLIDER_THUMB / 2 + (box.width - SLIDER_THUMB) * share, box.y + box.height / 2, { steps: 3 })
    const sizes: Array<string | null> = []
    await dragTo(1)
    await page.mouse.down()
    for (const share of [1, 0.36, 0.31, 0]) {
      await dragTo(share)
      sizes.push(await sizeOf(page).getAttribute('aria-valuetext'))
    }
    await page.mouse.up()
    expect(sizes).toEqual(['400%', '100%', '100%', '50%'])
  })

  it('do not travel in a copied link', async ({ expect, onTestFinished }) => {
    const mine = await newBrowser(onTestFinished, { ...DESKTOP, permissions: ['clipboard-read', 'clipboard-write'] })
    const page = await open(mine, servers.shop.url)
    const usual = await pictureOf(page)
    await openPanel(page)
    await setSize(page, '400')
    await panelOf(page).getByRole('tab', { name: '어둡게' }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '링크 복사' }).click()
    const link = await page.evaluate(() => navigator.clipboard.readText())

    const theirs = await open(await newBrowser(onTestFinished), link)

    expect(await pictureOf(theirs)).toEqual(usual)
    expect(await theirs.locator('.dark').count()).toBe(0)
  })

  it('open the saved view unless the address names one', async ({ expect, onTestFinished }) => {
    const context = await newBrowser(onTestFinished)
    const page = await open(context, servers.shop.url)
    await openPanel(page)
    await panelOf(page).getByRole('tablist', { name: '처음 열 때' }).getByRole('tab', { name: '목록' }).click()

    const [plain, named] = [await open(context, servers.shop.url), await open(context, `${servers.shop.url}/?view=canvas`)]

    await expect.poll(() => plain.locator('.fm-world').count()).toBe(0)
    await expect.poll(() => named.locator('.fm-world').count()).toBe(1)
  })

  it('keep every button of the top bar on the screen at any width', async ({ expect, onTestFinished }) => {
    const page = await open(await newBrowser(onTestFinished), servers.translated.url)
    for (const width of [320, 360, 390, 640, 768, 900, 1024, 1280]) {
      await page.setViewportSize({ width, height: 844 })
      const box = (await page.getByRole('button', { name: '보기 설정', exact: true }).boundingBox())!
      const overflow = await page.locator('header').first().evaluate((bar) => bar.scrollWidth - bar.clientWidth)
      expect([width, box.x + box.width <= width + HALF_PIXEL, overflow]).toEqual([width, true, 0])
    }
  })

  it('stop animations made with CSS when motion is reduced', async ({ expect, onTestFinished }) => {
    const page = await open(await newBrowser(onTestFinished), servers.shop.url)
    const moving = () => page.locator('[class*="motion-reduce:transition-none"]').first().evaluate((element) => getComputedStyle(element).transitionProperty)
    expect(await moving()).not.toBe('none')
    await openPanel(page)
    await page.getByRole('switch', { name: '움직임 줄이기' }).click()
    expect(await moving()).toBe('none')
  })
})
