import { mkdtemp } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { writeSizedMap } from '../../../tools/viewer-map/sample/sized-map.mjs'
import { startDevServer } from '../src/dev-server.js'

const SIZES = [5, 8, 14, 22, 47] as const
const LANGS = ['ko', 'en'] as const
const DESKTOP = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }
const SMALLEST_READABLE = 9.5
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
        center: [((box.left + box.right) / 2 - frame.left) / zoom, ((box.top + box.bottom) / 2 - frame.top) / zoom],
      }
    })
    const doOverlap = (a: typeof cards[number], b: typeof cards[number]) =>
      a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    const shown = names.filter(({ isShown }) => isShown)
    const covering = shown.filter(({ box }, index) => [...cards, ...shown.slice(index + 1).map((other) => other.box)].some((other) => doOverlap(box, other)))
    return { zoom, names, shown, covering: covering.map(({ id }) => id) }
  })

it.concurrent.for(MAPS)('shows readable names that cover nothing on a map of %i cards, %s', async ([size, lang]) => {
  await withMap(`${size}-${lang}`, DESKTOP, async (page) => {
    const { names, shown, covering } = await readNames(page)

    expect(covering).toEqual([])
    expect(Math.min(...shown.map(({ fontSize }) => fontSize))).toBeGreaterThanOrEqual(SMALLEST_READABLE)
    if (size <= 14) expect(shown).toHaveLength(names.length)
    else expect(shown.length).toBeGreaterThan(names.length / 5)
  })
  await withMap(`${size}-${lang}`, PHONE, async (page) => {
    const { names, covering } = await readNames(page)

    expect(covering).toEqual([])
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
      now.names.forEach(({ center }, index) => center.forEach((value, axis) => expect(Math.abs(value - before.names[index]!.center[axis]!)).toBeLessThan(1)))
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
    const { shown, names } = await readNames(page)
    expect(shown).toHaveLength(names.length)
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
