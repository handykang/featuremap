import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright'
import { afterAll, beforeAll, it, type TestContext } from 'vitest'
import { run } from '../src/cli.js'
import { startDevServer } from '../src/dev-server.js'

const SAMPLE = path.resolve(import.meta.dirname, '../../../tools/viewer-map/sample/featuremap.json')
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const STORY = '?storyline=first-order&storylineview=1'
const SCENES = 6
const SECONDS = 13.8
const SETTLED = [1, ...Array.from({ length: SCENES - 1 }, (_, index) => (index + 1) * 2.2 + 0.7)]
const NAMING_NEXT = Array.from({ length: SCENES }, (_, index) => (index + 1) * 2.2 - 0.3)
const SCENES_WITH_NEXT = [1, 4, 5]

let browser: Browser
let viewer: Awaited<ReturnType<typeof startDevServer>>
let folder: string
let singleFile: string

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-story-film-e2e-'))
  const io = { stdout: () => {}, stderr: () => {}, now: () => new Date(), cwd: folder }
  const [server, code] = await Promise.all([
    startDevServer({ target: SAMPLE, port: 0, portExplicit: true, host: '127.0.0.1' }),
    run(['build', SAMPLE, '--single-file', '--out', 'map.html'], io),
  ])
  if (code !== 0) throw new Error('The single file was not built')
  viewer = server
  singleFile = pathToFileURL(path.join(folder, 'map.html')).href
  browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
})
afterAll(async () => {
  await browser?.close()
  await viewer?.close()
  await rm(folder, { recursive: true, force: true })
})

interface Options extends BrowserContextOptions {
  address?: string
  story?: string
  prepare?: (page: Page) => Promise<unknown>
}

async function openFilm({ address = viewer.url, story = STORY, prepare, ...screen }: Options, onTestFinished: TestContext['onTestFinished']) {
  const context = await browser.newContext(screen)
  onTestFinished(() => context.close())
  context.setDefaultTimeout(8000)
  const page = await context.newPage()
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  await prepare?.(page)
  await page.goto(`${address}${story}`)
  await page.getByRole('tab', { name: '순서대로' }).click()
  await page.locator('canvas[data-film-state="ready"]').waitFor()
  return { page, problems }
}

async function save(page: Page, name: string): Promise<{ bytes: Buffer; fileName: string }> {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 40_000 }), page.getByRole('button', { name }).click()])
  return { bytes: await readFile(await download.path()), fileName: download.suggestedFilename() }
}

interface Watched {
  width: number
  height: number
  seconds: number
  filledBars: number[]
  thumbnails: number[][]
  stages: number[][]
  names: number[][]
}

const LOOK_AT_PICTURE = `
  const partOf = (picture, width, top, bottom) => {
    const small = Object.assign(document.createElement('canvas'), { width: 120, height: 80 })
    const context = small.getContext('2d', { willReadFrequently: true })
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture, 0, top, width, bottom - top, 0, 0, 120, 80)
    return [...context.getImageData(0, 0, 120, 80).data]
  }
  const stageOf = (picture, width, height) => partOf(picture, width, 0, Math.floor(height - (88 / 1000) * width) - 2)
  const nameOf = (picture, width, height) => partOf(picture, width, Math.ceil(height - (84 / 1000) * width), Math.floor(height - (36 / 1000) * width))
  const thumbnailOf = (picture) => {
    const small = Object.assign(document.createElement('canvas'), { width: 60, height: 40 })
    const context = small.getContext('2d', { willReadFrequently: true })
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture, 0, 0, 60, 40)
    return [...context.getImageData(0, 0, 60, 40).data].filter((_, at) => at % 4 !== 3)
  }
  const countFilledBars = (picture, width, height) => {
    const full = Object.assign(document.createElement('canvas'), { width, height })
    const context = full.getContext('2d', { willReadFrequently: true })
    context.drawImage(picture, 0, 0)
    const countOnLine = (y) => {
      const { data } = context.getImageData(0, y, width, 1)
      const isFilled = (x) => x >= 0 && data[x * 4 + 2] > 190 && data[x * 4] < 120 && data[x * 4 + 1] < 120
      return Array.from({ length: width }, (_, x) => x).filter((x) => isFilled(x) && !isFilled(x - 1)).length
    }
    const middle = Math.round(height - (29 / 1000) * width)
    return Math.max(...[-6, -3, 0, 3, 6].map((shift) => countOnLine(middle + shift)))
  }
`

function watchGif(page: Page, bytes: Buffer, seconds: readonly number[] = SETTLED): Promise<Watched> {
  return page.evaluate(`(async () => {
    ${LOOK_AT_PICTURE}
    const data = Uint8Array.from(atob('${bytes.toString('base64')}'), (character) => character.charCodeAt(0))
    const decoder = new ImageDecoder({ data, type: 'image/gif' })
    await decoder.tracks.ready
    await decoder.completed
    const wanted = ${JSON.stringify(seconds)}
    const seen = { filledBars: [], thumbnails: [], stages: [], names: [] }
    for (let frameIndex = 0; frameIndex < decoder.tracks.selectedTrack.frameCount; frameIndex += 1) {
      const { image } = await decoder.decode({ frameIndex })
      const start = image.timestamp / 1e6
      seen.width = image.displayWidth
      seen.height = image.displayHeight
      seen.seconds = start + image.duration / 1e6
      if (wanted.length > 0 && wanted[0] < seen.seconds) {
        wanted.shift()
        seen.filledBars.push(countFilledBars(image, seen.width, seen.height))
        seen.thumbnails.push(thumbnailOf(image))
        seen.stages.push(stageOf(image, seen.width, seen.height))
        seen.names.push(nameOf(image, seen.width, seen.height))
      }
      image.close()
    }
    return seen
  })()`)
}

function watchVideo(page: Page, bytes: Buffer, seconds: readonly number[] = SETTLED): Promise<Watched> {
  return page.evaluate(`(async () => {
    ${LOOK_AT_PICTURE}
    const data = Uint8Array.from(atob('${bytes.toString('base64')}'), (character) => character.charCodeAt(0))
    const video = Object.assign(document.createElement('video'), { muted: true, src: URL.createObjectURL(new Blob([data], { type: 'video/mp4' })) })
    await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(new Error(video.error.message)) })
    const seen = { width: video.videoWidth, height: video.videoHeight, seconds: video.duration, filledBars: [], thumbnails: [], stages: [], names: [] }
    for (const second of ${JSON.stringify(seconds)}) {
      await new Promise((resolve) => { video.onseeked = resolve; video.currentTime = second })
      seen.filledBars.push(countFilledBars(video, seen.width, seen.height))
      seen.thumbnails.push(thumbnailOf(video))
      seen.stages.push(stageOf(video, seen.width, seen.height))
      seen.names.push(nameOf(video, seen.width, seen.height))
    }
    return seen
  })()`)
}

async function photographPreview(page: Page): Promise<number[][]> {
  const pictures: number[][] = []
  for (let scene = 1; scene <= SCENES; scene += 1) {
    await page.getByRole('button', { name: new RegExp(`^${scene}번째 화면`) }).click()
    await page.locator(`canvas[data-film-scene="${scene}"]`).waitFor()
    pictures.push(await page.evaluate(`(() => { ${LOOK_AT_PICTURE}; return thumbnailOf(document.querySelector('canvas[data-film-state]')) })()`))
  }
  return pictures
}

const difference = (a: number[], b: number[]) => a.reduce((sum, value, at) => sum + Math.abs(value - b[at]!), 0) / a.length
const largestDifference = (a: number[], b: number[]) => a.reduce((largest, value, at) => Math.max(largest, Math.abs(value - b[at]!)), 0)
const EVERY_SCENE_IN_ORDER = Array.from({ length: SCENES }, (_, index) => index + 1)

it.concurrent.for([
  { button: 'GIF 저장', extension: 'gif', watch: watchGif, signature: 'GIF89a', at: 0 },
  { button: '영상 저장', extension: 'mp4', watch: watchVideo, signature: 'ftyp', at: 4 },
])('saves what the preview shows as $extension', async ({ button, extension, watch, signature, at }, { expect, onTestFinished }) => {
  const { page, problems } = await openFilm({ ...DESKTOP, reducedMotion: 'reduce' }, onTestFinished)
  const preview = await photographPreview(page)

  const { bytes, fileName } = await save(page, button)
  const film = await watch(page, bytes)

  expect(fileName).toMatch(new RegExp(`storyline\\.${extension}$`))
  expect(bytes.subarray(at, at + signature.length).toString()).toBe(signature)
  expect(film.seconds).toBeCloseTo(SECONDS, 1)
  expect(film.filledBars).toEqual(EVERY_SCENE_IN_ORDER)
  expect(Math.max(...film.thumbnails.map((picture, index) => difference(picture, preview[index]!)))).toBeLessThan(6)
  expect(problems).toEqual([])
})

it.concurrent.for([
  { button: 'GIF 저장', extension: 'gif', watch: watchGif },
  { button: '영상 저장', extension: 'mp4', watch: watchVideo },
])('never covers the picture with the name of the next step in the $extension', async ({ button, watch }, { expect, onTestFinished }) => {
  const { page } = await openFilm({ ...DESKTOP, reducedMotion: 'reduce' }, onTestFinished)
  const { bytes } = await save(page, button)

  const settled = await watch(page, bytes)
  const naming = await watch(page, bytes, NAMING_NEXT)

  const changedMost = (from: number[][], to: number[][]) => from.map((picture, index) => largestDifference(picture, to[index]!))
  const named = changedMost(settled.names, naming.names).flatMap((change, index) => (change > 40 ? [index + 1] : []))
  expect(Math.max(...changedMost(settled.stages, naming.stages))).toBeLessThan(16)
  expect(named).toEqual(SCENES_WITH_NEXT)
})

it.concurrent.for([320, 390, 768, 1440])('keeps the close button at the top right at %i pixels', async (width, { expect, onTestFinished }) => {
  const { page } = await openFilm({ viewport: { width, height: 844 }, reducedMotion: 'reduce' }, onTestFinished)
  const boxOf = async (name: string) => (await page.getByRole('tab', { name, exact: true }).boundingBox())!

  const close = (await page.getByRole('button', { name: '미리보기 닫기' }).boundingBox())!
  const title = (await page.getByRole('heading', { name: '첫 주문' }).boundingBox())!
  const [side, phone] = [await boxOf('나란히'), await boxOf('휴대폰')]

  expect(Math.abs(close.y + close.height / 2 - (title.y + title.height / 2))).toBeLessThan(4)
  expect(close.x + close.width).toBeCloseTo(width - 20, -1)
  expect(phone.x + phone.width).toBeLessThanOrEqual(width - 20)
  expect(side.y > close.y + close.height - 2).toBe(width < 640)
})

it.concurrent.for([
  { width: 'desktop', screen: DESKTOP },
  { width: 'phone', screen: PHONE },
])('saves both files from one file without the internet on a $width', async ({ screen }, { expect, onTestFinished }) => {
  const { page, problems } = await openFilm({ ...screen, address: singleFile, offline: true }, onTestFinished)

  const gif = await save(page, 'GIF 저장')
  await page.getByRole('status').getByText('다운로드 폴더에 저장됨').waitFor()
  const video = await save(page, '영상 저장')

  expect([gif.bytes.subarray(0, 6).toString(), video.bytes.subarray(4, 8).toString()]).toEqual(['GIF89a', 'ftyp'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.viewport.width)
  expect(problems).toEqual([])
})

it.concurrent('stops saving when asked and can save again', async ({ expect, onTestFinished }) => {
  const { page } = await openFilm(DESKTOP, onTestFinished)
  let downloads = 0
  page.on('download', () => (downloads += 1))

  await page.getByRole('button', { name: 'GIF 저장' }).click()
  await page.getByRole('progressbar').waitFor()
  await page.getByRole('button', { name: '취소' }).click()

  await page.getByText('취소했습니다').waitFor()
  expect(downloads).toBe(0)
  expect(await page.getByRole('button', { name: 'GIF 저장' }).isEnabled()).toBe(true)
})

it.concurrent('points to the GIF where the browser cannot encode H.264', async ({ expect, onTestFinished }) => {
  const withoutEncoder = (page: Page) => page.addInitScript(() => Reflect.deleteProperty(window, 'VideoEncoder'))
  const { page } = await openFilm({ ...DESKTOP, prepare: withoutEncoder }, onTestFinished)

  await page.getByText('MP4 영상을 만들지 못합니다').waitFor()

  expect(await page.getByRole('button', { name: '영상 저장' }).isDisabled()).toBe(true)
  expect(await page.getByRole('button', { name: 'GIF 저장' }).isEnabled()).toBe(true)
})

it.concurrent('says how many pictures it could not read, and still saves', async ({ expect, onTestFinished }) => {
  const withoutOnePicture = (page: Page) => page.route('**/pay-web.svg', (route) => route.abort())
  const { page } = await openFilm({ ...DESKTOP, prepare: withoutOnePicture }, onTestFinished)

  await page.getByText('이미지 1개는 사이트가 복사를 막아 빠졌습니다.').waitFor()

  expect((await save(page, 'GIF 저장')).bytes.length).toBeGreaterThan(1000)
})

it.concurrent('plays by itself, unless motion is reduced', async ({ expect, onTestFinished }) => {
  const [moving, still] = await Promise.all([
    openFilm(DESKTOP, onTestFinished),
    openFilm({ ...DESKTOP, reducedMotion: 'reduce' }, onTestFinished),
  ])

  await moving.page.locator('canvas[data-film-scene="2"]').waitFor()

  expect(await still.page.locator('canvas[data-film-state]').getAttribute('data-film-scene')).toBe('1')
  expect(await still.page.getByRole('button', { name: '재생', exact: true }).count()).toBe(1)
})

it.concurrent('never loses the place of the keyboard, and Escape only ends choosing an area', async ({ expect, onTestFinished }) => {
  const { page } = await openFilm({ ...DESKTOP, reducedMotion: 'reduce' }, onTestFinished)
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim())
  const button = (name: string) => page.getByRole('button', { name, exact: true })

  await button('영역 고치기').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+ArrowLeft')
  await button('자동으로 되돌리기').focus()
  await page.keyboard.press('Enter')
  await expect.poll(focused).toMatch(/^크게 보일 영역/)
  await button('완료').focus()
  await page.keyboard.press('Escape')
  await expect.poll(focused).toBe('영역 고치기')

  await button('GIF 저장').focus()
  await page.keyboard.press('Enter')
  await expect.poll(focused).toBe('취소')
  await page.keyboard.press('Enter')
  await expect.poll(focused).toBe('GIF 저장')
})

it.concurrent('does not save the earlier choice while the next pictures are still loading', async ({ expect, onTestFinished }) => {
  let letThrough = () => {}
  const isAllowed = new Promise<void>((resolve) => (letThrough = resolve))
  const holdPhonePictures = (page: Page) =>
    page.route('**/list-phone.svg', async (route) => {
      await isAllowed
      await route.continue()
    })
  const { page } = await openFilm({ ...DESKTOP, story: '?story=product-list&story=payment&storyview=1', prepare: holdPhonePictures }, onTestFinished)
  const saveGif = page.getByRole('button', { name: 'GIF 저장' })
  await expect.poll(() => saveGif.isEnabled()).toBe(true)

  await page.getByRole('tab', { name: '휴대폰' }).click()
  expect(await saveGif.isEnabled()).toBe(false)
  letThrough()

  await expect.poll(() => saveGif.isEnabled()).toBe(true)
})

it.concurrent('keeps an area chosen by hand until it is given back', async ({ expect, onTestFinished }) => {
  const { page } = await openFilm({ ...DESKTOP, reducedMotion: 'reduce' }, onTestFinished)
  const editArea = () => page.getByRole('button', { name: '영역 고치기' }).click()
  const giveBack = page.getByRole('button', { name: '자동으로 되돌리기' })
  await editArea()
  const corner = (await page.locator('[data-film-corner="00"]').boundingBox())!

  await page.mouse.move(corner.x + 8, corner.y + 8)
  await page.mouse.down()
  await page.mouse.move(corner.x + 160, corner.y + 90, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: '나란히' }).click()
  await page.getByRole('tab', { name: '순서대로' }).click()
  await editArea()

  expect(await giveBack.isEnabled()).toBe(true)
  await giveBack.click()
  expect(await giveBack.isDisabled()).toBe(true)
})
