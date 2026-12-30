import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startDevServer, type DevServer } from '../src/dev-server.js'
import { writeReusedMap } from '../../../tools/viewer-map/sample/reused-map.mjs'

const SCREENS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: 'phone', viewport: { width: 390, height: 844 } },
] as const
const SIZES = [1, 3, 8] as const

let browser: Browser
let folder: string
const servers = new Map<number, DevServer>()

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-reused-'))
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
  await Promise.all(
    SIZES.map(async (signUpCards) => {
      const map = await writeReusedMap(path.join(folder, `${signUpCards}`), { signUpCards })
      servers.set(signUpCards, await startDevServer({ target: map, port: 0, portExplicit: true, host: '127.0.0.1' }))
    }),
  )
})
afterAll(async () => {
  await browser?.close()
  await Promise.all([...servers.values()].map((server) => server.close()))
  await rm(folder, { recursive: true, force: true })
})

async function openMap(query: string, viewport: { width: number; height: number }, signUpCards: number, visit: (page: Page, problems: string[]) => Promise<void>) {
  const page = await browser.newPage({ viewport })
  const problems: string[] = []
  page.on('console', (message) => {
    const { url } = message.location()
    const isBrowserAskingForIcon = url.endsWith('/favicon.ico')
    if (message.type() === 'error' && !isBrowserAskingForIcon) problems.push(`${message.text()} ${url}`)
  })
  page.on('pageerror', (error) => problems.push(error.message))
  try {
    await page.goto(`${servers.get(signUpCards)!.url}/${query}`)
    await page.locator('[data-reused-flow]').first().waitFor()
    await visit(page, problems)
  } finally {
    await page.close()
  }
}

function findLayoutProblems() {
  const boxesOf = (selector: string) =>
    [...document.querySelectorAll<HTMLElement>(selector)].map((element) => ({ name: element.textContent?.slice(0, 24) ?? '', element, box: element.getBoundingClientRect() }))
  const doOverlap = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
  const overlapsAmong = (items: ReturnType<typeof boxesOf>) =>
    items.flatMap((one, index) => items.slice(index + 1).flatMap((other) => (doOverlap(one.box, other.box) ? [`${one.name} covers ${other.name}`] : [])))
  const isInside = (inner: DOMRect, outer: DOMRect) =>
    inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1
  const places = boxesOf('[data-reused-flow]')
  const small = boxesOf('[data-reused-card], [data-nested-use]')
  const spilled = boxesOf('[data-reused-card] > *, [data-reused-mark], [data-source-flow], [data-use-subtitle]').filter(
    ({ element, box }) => !isInside(box, element.closest('[data-reused-card], [data-reused-flow]')!.getBoundingClientRect()),
  )
  const outside = small.filter(({ element, box }) => !isInside(box, element.closest('[data-reused-flow]')!.getBoundingClientRect()))
  return [
    ...overlapsAmong([...boxesOf('[data-canvas-node="true"]'), ...places]),
    ...overlapsAmong(small),
    ...overlapsAmong(boxesOf('[data-reused-mark], [data-source-flow]')),
    ...overlapsAmong(boxesOf('[data-flow-name], [data-used-in], [data-canvas-node="true"]')),
    ...outside.map(({ name }) => `${name} is outside its place`),
    ...spilled.map(({ name }) => `text spills out: ${name}`),
    ...(document.documentElement.scrollWidth > window.innerWidth ? ['the page scrolls sideways'] : []),
  ]
}

describe.each(SCREENS)('a reused flow on $name', ({ viewport }) => {
  it.for(SIZES)('of %i cards keeps cards, text and places apart', async (signUpCards) => {
    await openMap('', viewport, signUpCards, async (page, problems) => {
      expect(await page.evaluate(findLayoutProblems)).toEqual([])
      expect(problems).toEqual([])
    })
  })

  it('has no overflow in the list', async () => {
    await openMap('?view=list', viewport, 8, async (page, problems) => {
      expect(await page.evaluate(findLayoutProblems)).toEqual([])
      expect(problems).toEqual([])
    })
  })

  it('opens the original card, and its address opens the same place again', async () => {
    await openMap('?flow=order', viewport, 3, async (page) => {
      await page.locator('[data-reused-card="sign-up-1"]').click()
      await page.getByRole('dialog').getByText('계정 / 회원가입').waitFor()
      expect(new URL(page.url()).search).toBe('?flow=order&card=sign-up-1&usein=order&use=join')

      await page.reload()
      await page.getByRole('dialog').getByText('계정 / 회원가입').waitFor()
      expect(await page.locator('[data-reused-card][aria-current="true"]').count()).toBe(1)
    })
  })

  it('goes to the source flow and back', async () => {
    await openMap('?flow=order', viewport, 3, async (page) => {
      await page.getByRole('button', { name: '원본 흐름 회원가입 열기' }).click()
      await page.getByRole('button', { name: /^쓰이는 곳/ }).click()
      await page.getByRole('menuitem', { name: '쇼핑 · 주문하기' }).click()
      await page.locator('[data-reused-flow="join"]').waitFor()
      expect(new URL(page.url()).search).toBe('?flow=order')
    })
  })
})
