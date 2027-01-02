import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { collectGarbage, footprint, launch, mainThread, openPage } from './browser.mjs'
import { writeLargeMap } from './large-map.mjs'
import { percentile, printComparison, summarize } from './stats.mjs'
import { serveFolder } from './static-server.mjs'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    repo: { type: 'string', multiple: true, default: [] },
    work: { type: 'string', default: '/tmp/featuremap-bench' },
    cards: { type: 'string', default: '300' },
    runs: { type: 'string', default: '5' },
    slowdown: { type: 'string', default: '1' },
    prepare: { type: 'boolean', default: false },
  },
})
const scenarios = positionals
const repos = values.repo.map((entry) => entry.split('=')).map(([label, folder]) => ({ label, folder: path.resolve(folder) }))
const runs = Number(values.runs)
const slowdown = Number(values.slowdown)
const cards = Number(values.cards)
const mapFolder = path.join(values.work, `map-${cards}`)
const buildFolder = (label) => path.join(values.work, `${label}-${cards}`)
const singleFile = (label) => path.join(values.work, `${label}-${cards}.html`)
const readerFile = (label) => path.join(values.work, `${label}-${cards}-reader.html`)

const CARD = '[data-canvas-node]'
const DRAG_CARD = 'f0-c1'

function watchOpening() {
  const marks = (window.__bench = {})
  const isInView = (element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect()
    return right > 0 && bottom > 0 && left < innerWidth && top < innerHeight
  }
  const check = () => {
    const nodes = document.querySelectorAll('[data-canvas-node]')
    if (nodes.length > 0) {
      marks.cards ??= performance.now()
      const screens = [...document.querySelectorAll('[data-card-screen]')].filter(isInView)
      if (screens.length > 0 && screens.every((screen) => screen.complete && screen.naturalWidth > 1)) {
        marks.screens = performance.now()
        return
      }
    }
    requestAnimationFrame(check)
  }
  requestAnimationFrame(check)
}

async function openViewer(browser, url, options) {
  const opened = await openPage(browser, options)
  await opened.page.addInitScript(watchOpening)
  await opened.page.goto(url, { waitUntil: 'commit' })
  await opened.page.waitForFunction(() => window.__bench?.screens, undefined, { timeout: 120_000 })
  return opened
}

const openingMarks = (page) => page.evaluate(() => ({ 'cards shown (ms)': window.__bench.cards, 'screens in view shown (ms)': window.__bench.screens }))

async function measureOpen(url) {
  const browser = await launch()
  const { page, session } = await openViewer(browser, url, { slowdown })
  const marks = await openingMarks(page)
  await page.waitForTimeout(1500)
  const { task, nodes } = await mainThread(session)
  await collectGarbage(session)
  const { heapMB } = await mainThread(session)
  const { rendererMB, gpuMB } = await footprint(browser)
  await browser.close()
  return { ...marks, 'main thread work (ms)': task, 'JS heap (MB)': heapMB, 'renderer memory (MB)': rendererMB, 'GPU memory (MB)': gpuMB, 'DOM nodes': nodes }
}

async function countFrames(page, session, act) {
  await page.evaluate(() => {
    const frames = (window.__frames = [])
    let last = performance.now()
    window.__isRecording = true
    const tick = (now) => {
      frames.push(now - last)
      last = now
      if (window.__isRecording) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  const before = await mainThread(session)
  await act()
  const after = await mainThread(session)
  const frames = (await page.evaluate(() => {
    window.__isRecording = false
    return window.__frames
  })).slice(1)
  return { perFrame: (after.task - before.task) / frames.length, p95: percentile(frames, 0.95), slow: (frames.filter((frame) => frame > 25).length / frames.length) * 100 }
}

const wheelEachFrame = (page, events) =>
  page.evaluate(async (wheels) => {
    const stage = document.querySelector('main')
    const box = stage.getBoundingClientRect()
    for (const wheel of wheels) {
      await new Promise(requestAnimationFrame)
      stage.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, ...wheel }))
    }
    await new Promise(requestAnimationFrame)
  }, events)

const moving = (name, { perFrame, p95, slow }) => ({ [`${name}: main thread per frame (ms)`]: perFrame, [`${name}: p95 frame (ms)`]: p95, [`${name}: frames over 25 ms (%)`]: slow })

async function zoomOutTo(page, share) {
  await page.keyboard.press('0')
  await page.waitForTimeout(800)
  if (share) await wheelEachFrame(page, Array.from({ length: share }, () => ({ deltaY: -10, ctrlKey: true })))
  await page.waitForTimeout(500)
}

async function measureMove(url) {
  const browser = await launch()
  const { page, session } = await openViewer(browser, url, { slowdown })
  await page.waitForTimeout(1000)
  const pan = Array.from({ length: 120 }, (_, index) => ({ deltaX: index < 60 ? 24 : -24, deltaY: index % 40 < 20 ? 30 : -14 }))
  const near = await countFrames(page, session, () => wheelEachFrame(page, pan))
  await zoomOutTo(page, 0)
  const far = await countFrames(page, session, () => wheelEachFrame(page, pan))
  const zoom = await countFrames(page, session, () => wheelEachFrame(page, Array.from({ length: 120 }, (_, index) => ({ deltaY: index < 60 ? -10 : 10, ctrlKey: true }))))
  await browser.close()
  return { ...moving('pan', near), ...moving('pan, whole map', far), ...moving('zoom', zoom) }
}

async function measureDrag(url) {
  const browser = await launch()
  const { page, session } = await openViewer(browser, url, { slowdown })
  await page.waitForTimeout(1000)
  await page.locator(`[data-item="${DRAG_CARD}"]`).hover()
  const grip = page.locator('[data-grip]').first()
  const box = await grip.boundingBox()
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  const frames = await countFrames(page, session, async () => {
    for (let step = 1; step <= 90; step += 1) await page.mouse.move(at.x + step * 4, at.y + Math.sin(step / 8) * 120)
  })
  const isMoving = (await page.locator('[data-move-home]').count()) > 0
  const dropped = Date.now()
  await page.mouse.up()
  await page.waitForFunction(() => !document.querySelector('main').className.includes('cursor-grabbing'))
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const settled = Date.now() - dropped
  await browser.close()
  if (!isMoving) throw new Error('The card did not move')
  return { ...moving('drag a card', frames), 'drop a card (ms)': settled }
}

async function timeUntil(page, act, isDone) {
  const started = await page.evaluate(() => performance.now())
  await act()
  await page.waitForFunction(isDone)
  return (await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now())))))) - started
}

async function measureUse(url) {
  const browser = await launch()
  const { page, session } = await openViewer(browser, url, { slowdown })
  await page.waitForTimeout(1000)
  const openCard = await timeUntil(page, () => page.evaluate((id) => document.querySelector(`[data-item="${id}"]`).click(), DRAG_CARD), () => document.querySelector('[role="dialog"]'))
  await page.waitForTimeout(600)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'))
  const openSearch = await timeUntil(page, () => page.keyboard.press('ControlOrMeta+k'), () => document.querySelector('[role="dialog"] input'))
  await page.keyboard.type('Step 12')
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await collectGarbage(session)
  const before = await mainThread(session)
  for (let turn = 0; turn < 15; turn += 1) {
    await page.evaluate((id) => document.querySelector(`[data-item="${id}"]`).click(), `f0-c${turn}`)
    await page.waitForFunction(() => Boolean(document.querySelector('[role="dialog"]')))
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'))
  }
  await page.waitForTimeout(500)
  await collectGarbage(session)
  const after = await mainThread(session)
  const pan = Array.from({ length: 240 }, (_, index) => ({ deltaX: index % 80 < 40 ? 40 : -40, deltaY: 30 }))
  await wheelEachFrame(page, pan)
  await page.waitForTimeout(1500)
  const { rendererMB, gpuMB } = await footprint(browser)
  await browser.close()
  return {
    'open a card (ms)': openCard,
    'open search (ms)': openSearch,
    'heap growth after 15 cards (MB)': after.heapMB - before.heapMB,
    'DOM growth after 15 cards (nodes)': after.nodes - before.nodes,
    'renderer memory after use (MB)': rendererMB,
    'GPU memory after use (MB)': gpuMB,
  }
}

async function measureImage(url) {
  const browser = await launch()
  const { page } = await openViewer(browser, url, { slowdown })
  await page.waitForTimeout(1000)
  let peak = 0
  let isSaving = true
  const watching = (async () => {
    while (isSaving) {
      const { rendererMB, gpuMB } = await footprint(browser)
      peak = Math.max(peak, rendererMB + gpuMB)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  })()
  const downloading = page.waitForEvent('download', { timeout: 120_000 })
  await page.locator('[data-flow-image="flow-0"]').focus()
  await page.keyboard.press('Enter')
  const started = Date.now()
  await page.getByRole('menuitem').first().click()
  const download = await downloading
  const taken = Date.now() - started
  isSaving = false
  await watching
  const { size } = await stat(await download.path())
  await browser.close()
  return { 'save a flow image (ms)': taken, 'peak memory while saving (MB)': peak, 'image size (MB)': size / 1024 / 1024 }
}

const SCENARIOS = {
  open: ({ url }) => measureOpen(url),
  'open-file': ({ file }) => measureOpen(file),
  move: ({ url }) => measureMove(url),
  drag: ({ url }) => measureDrag(url),
  use: ({ url }) => measureUse(url),
  image: ({ url }) => measureImage(url),
}

async function prepare() {
  await mkdir(values.work, { recursive: true })
  if (!existsSync(path.join(mapFolder, 'featuremap.json'))) {
    const browser = await launch()
    await writeLargeMap(mapFolder, cards, browser)
    await browser.close()
  }
  for (const { label, folder } of repos) {
    const build = (...args) => execFileSync('node', [path.join(folder, 'packages/cli/dist/bin.js'), 'build', path.join(mapFolder, 'featuremap.json'), ...args], { stdio: 'inherit' })
    build('-o', buildFolder(label))
    build('--single-file', '-o', singleFile(label))
    build('--single-file', '--reader', '-o', readerFile(label))
  }
}

if (values.prepare) await prepare()
const targets = await Promise.all(
  repos.map(async ({ label }) => {
    const server = await serveFolder(buildFolder(label))
    return { label, url: server.url, file: pathToFileURL(singleFile(label)).href, close: server.close }
  }),
)
const resultFile = path.join(values.work, 'results.json')
const saved = existsSync(resultFile) ? JSON.parse(await readFile(resultFile, 'utf8')) : {}
for (const scenario of scenarios) {
  const found = Object.fromEntries(targets.map(({ label }) => [label, []]))
  for (let run = 0; run < runs; run += 1) {
    for (const target of run % 2 ? [...targets].reverse() : targets) found[target.label].push(await SCENARIOS[scenario](target))
  }
  const results = Object.fromEntries(Object.entries(found).map(([label, list]) => [label, summarize(list)]))
  const title = `${scenario}, ${cards} cards${slowdown > 1 ? `, CPU ${slowdown}x slower` : ''}`
  saved[title] = results
  printComparison(title, results)
}
await writeFile(resultFile, JSON.stringify(saved, null, 2))
for (const target of targets) target.close()
