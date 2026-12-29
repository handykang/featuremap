import { mkdtemp } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { writeSizedMap } from '../../../tools/viewer-map/sample/sized-map.mjs'
import { startDevServer } from '../src/dev-server.js'

const SIZES = [5, 8, 14, 22, 47] as const
const LANGS = ['ko', 'en'] as const
const DESKTOP = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }
const SMALLEST_READABLE = 9.5
const CARD_WIDTH_IN_0_3_0 = {
  ko: { 5: [185.5, 115.1], 8: [182.3, 111.9], 14: [182.3, 99.1], 22: [134.3, 160.8], 47: [95.9, 160.8] },
  en: { 5: [179.1, 111.9], 8: [172.7, 111.9], 14: [172.7, 99.1], 22: [134.3, 160.8], 47: [95.9, 160.8] },
} as const
const MAPS = SIZES.flatMap((size) => LANGS.map((lang) => [size, lang] as const))

type DevServer = Awaited<ReturnType<typeof startDevServer>>
let browser: Browser
const servers = new Map<string, DevServer>()

beforeAll(async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-line-names-e2e-'))
  await Promise.all(
    MAPS.map(async ([size, lang]) => {
      const name = `${size}-${lang}`
      const target = await writeSizedMap(path.join(folder, name), size, lang)
      servers.set(name, await startDevServer({ target, port: 0, portExplicit: true, host: '127.0.0.1' }))
    }),
  )
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})

afterAll(async () => {
  await browser?.close()
  await Promise.all([...servers.values()].map((server) => server.close()))
})

async function withMap(name: string, viewport: { width: number; height: number }, look: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    await page.goto(servers.get(name)!.url)
    await page.locator('[data-canvas-node]').first().waitFor()
    await look(page)
  } finally {
    await context.close()
  }
}

const readNames = (page: Page) =>
  page.locator('.fm-world').evaluate((world: HTMLElement) => {
    const frame = world.getBoundingClientRect()
    const zoom = frame.width / world.offsetWidth
    const boxOf = (element: Element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect()
      return { left, top, right, bottom }
    }
    const cards = [...world.querySelectorAll('[data-canvas-node]')].map(boxOf)
    const names = [...world.querySelectorAll<HTMLElement>('[data-edge-label]')].map((label, index) => {
      const box = boxOf(label)
      return {
        id: `${index} ${label.textContent}`,
        isShown: getComputedStyle(label).opacity !== '0',
        box,
        lines: label.children.length,
        fontSize: (parseFloat(getComputedStyle(label).fontSize) * (box.right - box.left)) / label.offsetWidth,
        place: [parseFloat(label.style.left), parseFloat(label.style.top)],
      }
    })
    const doOverlap = (a: typeof cards[number], b: typeof cards[number]) =>
      a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    const shown = names.filter(({ isShown }) => isShown)
    const covering = shown.filter(({ box }, index) => [...cards, ...shown.slice(index + 1).map((other) => other.box)].some((other) => doOverlap(box, other)))
    return { zoom, cardWidth: Math.max(...cards.map(({ left, right }) => right - left)), names, shown, covering: covering.map(({ id }) => id) }
  })

it.concurrent.for(MAPS)('opens a map of %i cards with cards as large as in 0.3.0 and readable names that cover nothing, %s', async ([size, lang]) => {
  const [desktopWidth, phoneWidth] = CARD_WIDTH_IN_0_3_0[lang][size]
  await withMap(`${size}-${lang}`, DESKTOP, async (page) => {
    const { names, shown, covering, cardWidth } = await readNames(page)

    expect(cardWidth).toBeGreaterThanOrEqual(desktopWidth)
    expect(covering).toEqual([])
    expect(Math.min(...shown.map(({ fontSize }) => fontSize))).toBeGreaterThanOrEqual(SMALLEST_READABLE)
    expect(shown.length).toBeGreaterThanOrEqual(names.length * 0.6)
  })
  await withMap(`${size}-${lang}`, PHONE, async (page) => {
    const { names, shown, covering, cardWidth } = await readNames(page)

    expect(cardWidth).toBeGreaterThanOrEqual(phoneWidth)
    expect(covering).toEqual([])
    expect(Math.min(...shown.map(({ fontSize }) => fontSize))).toBeGreaterThanOrEqual(SMALLEST_READABLE)
    expect(shown.length).toBeGreaterThanOrEqual(names.length * 0.6)
    expect(Math.max(...names.map(({ lines }) => lines))).toBeLessThanOrEqual(2)
  })
})

it.concurrent.for(LANGS)('keeps every name in its place and never takes one away while zooming in, %s', async (lang) => {
  await withMap(`22-${lang}`, DESKTOP, async (page) => {
    await page.mouse.move(700, 450)
    let before = await readNames(page)
    while (before.zoom < 1) {
      await page.keyboard.press('+')
      const now = await readNames(page)
      expect(now.covering).toEqual([])
      expect(now.shown.map(({ id }) => id)).toEqual(expect.arrayContaining(before.shown.map(({ id }) => id)))
      expect(now.names.map(({ place }) => place)).toEqual(before.names.map(({ place }) => place))
      before = now
    }
    expect(before.shown).toHaveLength(before.names.length)
  })
})

it.concurrent.for(LANGS)('opens a map of many cards on a phone with two whole columns, %s', async (lang) => {
  await withMap(`22-${lang}`, PHONE, async (page) => {
    const rights = await page.locator('[data-canvas-node]').evaluateAll((cards) => cards.map((card) => Math.round(card.getBoundingClientRect().right)))
    const [, second] = [...new Set(rights)].sort((a, b) => a - b)

    expect(second).toBeLessThanOrEqual(PHONE.width)
  })
})

it.concurrent('leaves the names alone when a card is hovered', async () => {
  await withMap('14-ko', DESKTOP, async (page) => {
    const placesOf = async () => (await readNames(page)).names.map(({ isShown, box }) => ({ isShown, box }))
    const before = await placesOf()
    await page.locator('[data-canvas-node]').nth(7).hover()
    expect(await placesOf()).toEqual(before)
  })
})

it.concurrent.for([
  ['ko', '여기서 갈 수 있는 화면'],
  ['en', 'Where you can go from here'],
] as const)('lists the names of the lines that leave a hovered card, %s', async ([lang, heading]) => {
  await withMap(`8-${lang}`, DESKTOP, async (page) => {
    await page.locator('[data-canvas-node]').first().hover()
    const list = page.getByRole('tooltip')
    await list.getByText(heading).waitFor()

    expect(await list.getByRole('listitem').allTextContents()).toEqual(
      lang === 'ko' ? ['책 고르기 → 책 찾기', '책장 보기 → 내 책장'] : ['Pick a book → Find a book', 'See shelf → My shelf'],
    )
  })
})

it.concurrent('leaves the lines alone while the window changes a little and keeps the card in place when it changes a lot', async () => {
  await withMap('22-ko', DESKTOP, async (page) => {
    for (let step = 0; step < 4; step += 1) await page.keyboard.press('+')
    const cards = page.locator('[data-canvas-node]')
    const placesOf = () => cards.evaluateAll((all: HTMLElement[]) => all.map(({ style }) => `${style.left} ${style.top}`))
    const middle = await cards.evaluateAll((all) => {
      const distances = all.map((card) => {
        const { left, right, top, bottom } = card.getBoundingClientRect()
        return Math.hypot((left + right) / 2 - 670, (top + bottom) / 2 - 476)
      })
      return distances.indexOf(Math.min(...distances))
    })
    const [places, box] = [await placesOf(), await cards.nth(middle).boundingBox()]

    await page.setViewportSize({ width: DESKTOP.width - 10, height: DESKTOP.height - 60 })
    expect(await placesOf()).toEqual(places)

    await page.setViewportSize({ width: 1100, height: DESKTOP.height })
    await vi.waitFor(async () => expect(await placesOf()).not.toEqual(places))
    const now = await cards.nth(middle).boundingBox()
    expect(Math.hypot(now!.x - box!.x, now!.y - box!.y)).toBeLessThan(2)
  })
})
