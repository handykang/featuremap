import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, it, type TestContext } from 'vitest'
import { run } from '../src/cli.js'

const EXAMPLES = path.resolve(import.meta.dirname, '../../../examples')
const CARD = '[data-canvas-node]'
const SCREENS = [
  ['desktop', { viewport: { width: 1440, height: 900 } }],
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
] as const

const HARD_TEXT = '</script><script>window.isBroken = true</script><!--<script> \u2028\u2029 &amp; "quoted" $& $1'
const ONLINE_IMAGE = 'https://images.example.com/away.png'
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

let browser: Browser
let folder: string

async function build(map: string, name: string, options: string[] = []): Promise<void> {
  const io = { stdout: () => {}, stderr: () => {}, now: () => new Date(), cwd: folder }
  const code = await run(['build', map, '--single-file', '--out', `${name}.html`, ...options], io)
  if (code !== 0) throw new Error(`build of ${name} failed`)
}

async function writeHardMap(): Promise<string> {
  const map = path.join(folder, 'hard')
  await mkdir(map)
  await writeFile(path.join(map, 'here.png'), PIXEL)
  await writeFile(
    path.join(map, 'featuremap.json'),
    JSON.stringify({
      schemaVersion: '1.0',
      meta: { name: HARD_TEXT, lang: 'ko', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
      flows: [
        {
          id: 'main',
          title: HARD_TEXT,
          cards: [
            { id: 'here', title: HARD_TEXT, views: { web: { image: 'here.png' } } },
            { id: 'gone', title: 'Gone', views: { web: { image: 'gone.png' } } },
            { id: 'away', title: 'Away', views: { web: { image: ONLINE_IMAGE } } },
          ],
          edges: [],
        },
      ],
    }),
  )
  return path.join(map, 'featuremap.json')
}

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-single-file-e2e-'))
  const photosorter = path.join(EXAMPLES, 'photosorter')
  await Promise.all([
    build(photosorter, 'developer'),
    build(photosorter, 'reader', ['--reader', '--logo', path.join(photosorter, 'shots/landing-web.webp'), '--home', 'https://example.com']),
    build(await writeHardMap(), 'hard'),
  ])
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(() => browser?.close())

interface Opened {
  page: Page
  problems: string[]
  visit: (search: string) => Promise<void>
}

async function openAlone(name: string, screen: BrowserContextOptions, onTestFinished: TestContext['onTestFinished']): Promise<Opened> {
  const emptyFolder = await mkdtemp(path.join(folder, 'received-'))
  const file = path.join(emptyFolder, 'map.html')
  await copyFile(path.join(folder, `${name}.html`), file)
  const context = await browser.newContext({ ...screen, offline: true, permissions: ['clipboard-read', 'clipboard-write'] })
  onTestFinished(() => context.close())
  context.setDefaultTimeout(8000)
  const page = await context.newPage()
  const problems: string[] = []
  const address = pathToFileURL(file).href
  page.on('request', (request) => {
    const isInsideTheFile = /^(?:blob|data):/.test(request.url()) || request.url().split('?')[0] === address
    if (!isInsideTheFile) problems.push(`asked for ${request.url()}`)
  })
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  const visit = async (search: string) => {
    await page.goto(`${address}${search}`)
    await page.locator('[data-featuremap-viewer]').waitFor()
  }
  return { page, problems, visit }
}

async function waitForPictures(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const pictures = [...document.images]
    for (const picture of pictures) picture.loading = 'eager'
    return pictures.length > 0 && pictures.every(({ complete, naturalWidth }) => complete && naturalWidth > 0)
  })
}

const waitForMovingVideo = (page: Page) =>
  page.waitForFunction(() => [...document.querySelectorAll('video')].some(({ videoWidth, currentTime }) => videoWidth > 0 && currentTime > 0.2))

const countFailedPictures = (page: Page) => page.locator('[data-image-failed]').count()

it.concurrent.for(SCREENS)('shows every part of the map from one file without the internet on a %s', async ([, screen], { expect, onTestFinished }) => {
  const { page, problems, visit } = await openAlone('developer', screen, onTestFinished)

  await visit('?view=canvas')
  await expect.poll(() => page.locator(CARD).count()).toBe(5)
  await waitForPictures(page)
  await visit('?view=list')
  await page.getByRole('main').getByText('첫 화면').first().waitFor()
  await visit('?card=landing&diff=1.1.0')
  await page.getByRole('dialog').waitFor()
  await waitForPictures(page)
  expect(await page.getByRole('dialog').locator('img').count()).toBeGreaterThan(1)
  await page.reload()
  await page.getByRole('dialog').waitFor()
  expect(await countFailedPictures(page)).toBe(0)
  await visit('?replay=date-organize')
  await waitForMovingVideo(page)

  expect(problems).toEqual([])
})

it.concurrent.for(SCREENS)('shows the reader page from one file without the internet on a %s', async ([, screen], { expect, onTestFinished }) => {
  const { page, problems, visit } = await openAlone('reader', screen, onTestFinished)

  await visit('?view=list')
  await waitForPictures(page)
  await visit('?view=canvas')
  await waitForPictures(page)
  await page.getByRole('button', { name: '순서대로 보기' }).click()
  await waitForMovingVideo(page)

  expect(await countFailedPictures(page)).toBe(0)
  expect(problems).toEqual([])
})

it.concurrent('keeps the opened card in the address and hides the link that only works on this computer', async ({ expect, onTestFinished }) => {
  const { page, visit } = await openAlone('developer', SCREENS[0][1], onTestFinished)
  await visit('')

  await page.locator(CARD).first().click()

  await expect.poll(() => new URL(page.url()).searchParams.get('card')).toBe('landing')
  expect(await page.getByRole('button', { name: '링크 복사' }).count()).toBe(0)
})

it.concurrent('saves and copies a storyline picture and says why Markdown is off', async ({ expect, onTestFinished }) => {
  const { page, problems, visit } = await openAlone('developer', SCREENS[0][1], onTestFinished)
  await visit('?story=landing&story=ai-results&storyview=1')
  const preview = page.getByRole('dialog', { name: '스토리라인 미리보기' })
  await preview.locator('canvas[data-story-state="ready"]').waitFor()

  const [download] = await Promise.all([page.waitForEvent('download'), preview.getByRole('button', { name: 'PNG 저장' }).click()])
  await preview.getByRole('button', { name: 'PNG 복사' }).click()

  await preview.getByRole('status').getByText('복사됨').waitFor()
  expect((await readFile(await download.path())).subarray(1, 4).toString()).toBe('PNG')
  expect(await preview.getByRole('button', { name: '마크다운 복사' }).isDisabled()).toBe(true)
  await preview.getByText('PNG를 쓰세요').waitFor()
  expect(problems).toEqual([])
})

it.concurrent('copies the text of a card and switches the theme', async ({ expect, onTestFinished }) => {
  const { page, problems, visit } = await openAlone('developer', SCREENS[0][1], onTestFinished)
  await visit('?card=landing')

  await page.getByRole('button', { name: /에이전트 정보 복사/ }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('landing')
  await page.getByRole('button', { name: '원본 JSON' }).click()
  await page.waitForFunction(() => document.querySelectorAll('[role="dialog"] pre [style*="--agent-code-light"]').length > 3)
  await visit('')
  await page.getByRole('button', { name: '어두운 테마로 바꾸기' }).click()

  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true)
  expect(problems).toEqual([])
})

it.concurrent('shows text that looks like HTML as it is, and tells which pictures are missing', async ({ expect, onTestFinished }) => {
  const { page, problems, visit } = await openAlone('hard', SCREENS[0][1], onTestFinished)
  await visit('')

  await expect.poll(() => countFailedPictures(page)).toBe(2)
  await waitForPictures(page)

  expect(await page.title()).toBe(HARD_TEXT)
  expect(await page.locator(CARD).first().textContent()).toContain(HARD_TEXT)
  expect(await page.evaluate(() => 'isBroken' in window)).toBe(false)
  expect(problems.filter((problem) => !problem.includes(ONLINE_IMAGE) && !problem.includes('ERR_INTERNET_DISCONNECTED'))).toEqual([])
})

it.concurrent('still works in a mail preview, where the page has no address of its own', async ({ expect, onTestFinished }) => {
  const context = await browser.newContext({ ...SCREENS[0][1], offline: true })
  onTestFinished(() => context.close())
  const page = await context.newPage()
  const html = await readFile(path.join(folder, 'developer.html'), 'utf8')
  const mail = path.join(folder, 'mail.html')
  await writeFile(mail, '<iframe sandbox="allow-scripts" style="width: 1400px; height: 850px"></iframe>')
  await page.goto(pathToFileURL(mail).href)
  await page.locator('iframe').evaluate((frame: HTMLIFrameElement, source) => (frame.srcdoc = source), html)
  const preview = page.frameLocator('iframe')

  await preview.locator(CARD).first().click()

  await preview.getByRole('dialog').waitFor()
  await expect.poll(() => preview.locator('img').first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
})
