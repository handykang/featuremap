import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rename } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { promisify } from 'node:util'
import { makeEnglishMap } from './english-map.mjs'
import { featuremap, repoRoot } from './featuremap.mjs'
import { ogPage } from './og-page.mjs'

const run = promisify(execFile)
const { chromium } = createRequire(path.join(repoRoot, 'packages/cli/package.json'))('playwright')

const work = path.resolve(process.argv[2] ?? path.join(repoRoot, 'node_modules/.cache/home-media'))
const parts = new Set((process.argv[3] ?? 'films,stills,screens').split(','))
const media = path.join(repoRoot, 'apps/web/src/home/media')
const publicDir = path.join(repoRoot, 'apps/web/public')
const englishMap = path.join(work, 'en')
const maps = { ko: path.join(repoRoot, 'examples/photosorter'), en: englishMap }
const shapes = {
  wide: { filmSize: '1440x900', scale: '1280:800' },
  tall: { filmSize: '1080x1350', scale: '720:900' },
}
const TYPING_AT_SECONDS = { ko: 10, en: 12 }
const THEMES = ['light', 'dark']
const LANGUAGES = ['ko', 'en']
const DEMO_FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap'
const BEFORE_VERSION = '1.1.0'

const ffmpeg = (...args) => run('ffmpeg', ['-v', 'error', '-y', ...args])
const webp = (input, output, { quality = 82, width } = {}) =>
  run('cwebp', ['-quiet', '-q', String(quality), '-m', '6', ...(width ? ['-resize', String(width), '0'] : []), input, '-o', output])

async function film(language, theme, shape) {
  const name = `replay-${language}-${theme}-${shape}`
  const original = path.join(work, 'films', `${name}.mp4`)
  if (!existsSync(original)) {
    const unfinished = path.join(work, 'films', `unfinished-${name}.mp4`)
    await featuremap(['video', maps[language], '--size', shapes[shape].filmSize, '--theme', theme, '--out', unfinished])
    await rename(unfinished, original)
  }
  const scale = `scale=${shapes[shape].scale}:flags=lanczos`
  const still = async (seconds, output) => {
    const png = path.join(work, `${path.basename(output, '.webp')}.png`)
    await ffmpeg('-ss', String(seconds), '-i', original, '-frames:v', '1', png)
    await webp(png, output)
  }
  await Promise.all([
    ffmpeg('-i', original, '-vf', scale, '-an', '-c:v', 'libx264', '-preset', 'slower', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(media, `${name}.mp4`)),
    still(0, path.join(media, `${name}.webp`)),
    ...(shape === 'tall' ? [still(TYPING_AT_SECONDS[language], path.join(media, `typing-${language}-${theme}.webp`))] : []),
  ])
}

async function films() {
  const queue = LANGUAGES.flatMap((language) =>
    THEMES.flatMap((theme) => Object.keys(shapes).map((shape) => [language, theme, shape])),
  )
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await film(...next)
  }
  await Promise.all([worker(), worker()])
}

async function serve(language) {
  const child = spawn(process.execPath, [path.join(repoRoot, 'packages/cli/dist/bin.js'), 'dev', maps[language]])
  const url = await new Promise((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      const found = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk))
      if (found) resolve(found[0])
    })
    child.once('close', () => reject(new Error('featuremap dev stopped')))
  })
  return { url, stop: () => child.kill() }
}

async function openViewer(browser, { url, query = '', theme, width, height, isMobile = false }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile, hasTouch: isMobile, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(`${url}/${query}`)
  if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark mode', includeHidden: true }).dispatchEvent('click')
  await page.addStyleTag({ url: DEMO_FONTS })
  await page.mouse.move(0, 0)
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(700)
  return page
}

async function shoot(page, name, options = {}) {
  const png = path.join(work, `${name}.png`)
  await page.screenshot({ path: png, ...options })
  await webp(png, path.join(media, `${name}.webp`))
  await page.context().close()
}

async function changedConditions(browser, viewer, name) {
  const page = await openViewer(browser, { ...viewer, query: `?card=landing&diff=${BEFORE_VERSION}`, width: 1440, height: 1400 })
  const drawer = page.getByRole('dialog').last()
  const top = await drawer.getByText('5W1H Entry Conditions').boundingBox()
  const bottom = await drawer.getByText('Agent & Code Context').boundingBox()
  const box = await drawer.boundingBox()
  await shoot(page, name, { clip: { x: box.x + 1, y: top.y - 8, width: box.width - 1, height: bottom.y - top.y - 2 } })
}

async function storyImage(browser, viewer, name) {
  const query = '?story=landing&story=date-result&story=date-folders&storyview=1'
  const page = await openViewer(browser, { ...viewer, query, width: 1440, height: 900 })
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save PNG' }).click()
  const png = path.join(work, `${name}.png`)
  await (await download).saveAs(png)
  await webp(png, path.join(media, `${name}.webp`), { width: 1600 })
  await page.context().close()
}

async function stills(browser, language) {
  const server = await serve(language)
  try {
    for (const theme of THEMES) {
      const viewer = { url: server.url, theme }
      const query = '?card=date-result'
      await shoot(await openViewer(browser, { ...viewer, query, width: 1440, height: 860 }), `map-${language}-${theme}-wide`)
      await shoot(await openViewer(browser, { ...viewer, query, width: 390, height: 600, isMobile: true }), `map-${language}-${theme}-tall`)
      await changedConditions(browser, viewer, `changes-${language}-${theme}`)
    }
    await storyImage(browser, { url: server.url, theme: 'light' }, `story-${language}`)
  } finally {
    server.stop()
  }
}

async function appScreens() {
  const shots = (language) => path.join(maps[language], 'shots')
  const jobs = [
    [path.join(shots('ko'), 'landing-v1.1.webp'), 'landing-before'],
    [path.join(shots('ko'), 'date-folders-v1.1.webp'), 'folders-before'],
    ...LANGUAGES.flatMap((language) => [
      [path.join(shots(language), 'landing-web.webp'), `landing-${language}`],
      [path.join(shots(language), 'date-folders-web.webp'), `folders-${language}`],
    ]),
  ]
  await Promise.all(
    jobs.map(async ([source, name]) => {
      const png = path.join(work, `${name}.png`)
      await ffmpeg('-i', source, png)
      await webp(png, path.join(media, `${name}.webp`), { width: 1120 })
      await webp(png, path.join(media, `${name}-small.webp`), { width: 480 })
    }),
  )
}

async function shareImage(browser, language) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await page.setContent(await ogPage(language, path.join(work, `replay-${language}-light-wide.png`)))
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(publicDir, `og-${language}.png`) })
  await page.close()
}

await mkdir(path.join(work, 'films'), { recursive: true })
await mkdir(media, { recursive: true })
if (!existsSync(englishMap)) await makeEnglishMap(englishMap)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  await Promise.all([
    parts.has('films') && films(),
    parts.has('screens') && appScreens(),
    ...(parts.has('stills') ? LANGUAGES.map((language) => stills(browser, language)) : []),
  ])
  await Promise.all(LANGUAGES.map((language) => shareImage(browser, language)))
} finally {
  await browser.close()
}
