import path from 'node:path'
import { chromium, type Browser } from 'playwright'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { startDevServer } from '../src/dev-server.js'

const SAMPLE = path.resolve(import.meta.dirname, '../../../tools/viewer-map/sample/featuremap.json')

let browser: Browser
let server: Awaited<ReturnType<typeof startDevServer>>

beforeAll(async () => {
  server = await startDevServer({ target: SAMPLE, port: 0, portExplicit: true, host: '127.0.0.1' })
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  await server?.close()
})

it('says that an unreadable file failed instead of showing another column', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(server.url)
  const receipt = page.locator('[data-canvas-node]').filter({ hasText: '영수증' })

  await receipt.getByText('이미지를 불러오지 못함').waitFor()

  expect(await receipt.locator('img').count()).toBe(0)
})

it('chooses a column on a phone without covering the other buttons of the top bar', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto(server.url)
  const select = page.getByRole('button', { name: /^카드 이미지/ })
  await select.waitFor()
  for (const button of await page.getByRole('banner').getByRole('button').all()) await button.click({ trial: true, timeout: 3000 })

  await select.click()
  await page.getByRole('option', { name: '휴대폰' }).click()

  await expect.poll(() => new URL(page.url()).searchParams.get('column')).toBe('phone')
  await page.locator('[data-canvas-node]').filter({ hasText: '상품 상세' }).getByText('이 열에는 없음').waitFor()
})
