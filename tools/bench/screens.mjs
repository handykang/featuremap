import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { launch } from './browser.mjs'
import { serveFolder } from './static-server.mjs'

const { values } = parseArgs({ options: { repo: { type: 'string' }, out: { type: 'string' }, only: { type: 'string', default: '' } } })
const repo = path.resolve(values.repo)
const root = path.resolve(import.meta.dirname, '../..')
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DEVICES = { desktop: DESKTOP, phone: PHONE }

const press = (name) => (page) => page.getByRole('button', { name }).first().click()
const openSettings = press(/^(보기 설정|View settings|Display settings)$/)
const dark = { theme: 'dark' }
const hold = (pattern) => ({ hold: pattern })

const SCREENS = [
  ['viewer-canvas', 'shop', ''],
  ['viewer-canvas-dark', 'shop', '', { ...dark }],
  ['viewer-list', 'shop', '?view=list'],
  ['viewer-list-dark', 'shop', '?view=list', { ...dark }],
  ['viewer-detail', 'photosorter', '?card=landing'],
  ['viewer-detail-dark', 'photosorter', '?card=landing', { ...dark }],
  ['viewer-compare', 'photosorter', '?diff=1.1.0'],
  ['viewer-search', 'shop', '', { act: (page) => page.keyboard.press('ControlOrMeta+k') }],
  ['viewer-settings', 'shop', '', { act: openSettings }],
  ['viewer-settings-dark', 'shop', '', { act: openSettings, ...dark }],
  ['viewer-story', 'photosorter', '?story=landing&story=date-result&story=date-folders&storyview=1'],
  ['viewer-japanese', 'languages', '?lang=ja'],
  ['viewer-english', 'languages', '?lang=en'],
  ['viewer-loading', 'shop', '', hold('**/featuremap-bundle.json')],
  ['viewer-error', 'shop', '', { act: null, break: '**/featuremap-bundle.json' }],
  ['viewer-broken-images', 'shop', '', { break: '**/featuremap-assets/**' }],
  ['viewer-empty', 'empty', ''],
  ['reader', 'reader', ''],
  ['reader-dark', 'reader', '', { ...dark }],
  ['site-home-en', 'site', 'index.html', { locale: 'en-US' }],
  ['site-home-en-dark', 'site', 'index.html', { locale: 'en-US', ...dark }],
  ['site-home-ko', 'site', 'ko/index.html', { full: true }],
  ['site-demo', 'site', 'demo/index.html?lang=ko'],
  ['site-demo-dark', 'site', 'demo/index.html?lang=en&theme=dark'],
  ['site-404', 'site', '404.html'],
]

const work = await mkdtemp(path.join(os.tmpdir(), 'featuremap-screens-'))
const build = (name, map, ...args) => {
  const out = path.join(work, name)
  execFileSync(process.execPath, [path.join(repo, 'packages/cli/dist/bin.js'), 'build', map, '-o', out, ...args], { stdio: 'pipe' })
  return out
}

const emptyMap = path.join(work, 'empty.json')
await writeFile(emptyMap, JSON.stringify({ schemaVersion: '1.0', meta: { name: '빈 지도', lang: 'ko', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] }, flows: [{ id: 'later', title: '아직 없음', cards: [], edges: [] }] }))
const shop = path.join(root, 'tools/viewer-map/sample/featuremap.json')
const folders = {
  shop: build('shop', shop),
  reader: build('reader', shop, '--reader', '--theme', 'system'),
  photosorter: build('photosorter', path.join(root, 'examples/photosorter')),
  languages: build('languages', path.join(root, 'examples/multi-file')),
  empty: build('empty', emptyMap),
  site: path.join(repo, 'apps/web/dist'),
}
const servers = Object.fromEntries(await Promise.all(Object.entries(folders).map(async ([name, folder]) => [name, await serveFolder(folder)])))

async function shoot(browser, [name, site, address, options = {}], device) {
  const context = await browser.newContext({ ...DEVICES[device], locale: options.locale ?? 'ko-KR', colorScheme: options.theme ?? 'light', reducedMotion: 'reduce' })
  await context.addInitScript((theme) => localStorage.setItem('featuremap:theme', theme), options.theme ?? 'light')
  const page = await context.newPage()
  if (options.break) await page.route(options.break, (route) => route.fulfill({ status: 500, body: '' }))
  if (options.hold) await page.route(options.hold, () => new Promise(() => {}))
  await page.goto(`${servers[site].url}${address}`, { waitUntil: options.hold ? 'domcontentloaded' : 'networkidle' })
  await options.act?.(page)
  if (options.full) {
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        scrollTo(0, y)
        await new Promise((resolve) => setTimeout(resolve, 60))
      }
      scrollTo(0, 0)
    })
  }
  await page.waitForTimeout(700)
  await page.screenshot({ path: path.join(values.out, `${name}-${device}.png`), fullPage: options.full ?? false, animations: 'disabled' })
  await context.close()
}

await mkdir(values.out, { recursive: true })
const browser = await launch()
const jobs = SCREENS.filter(([name]) => name.includes(values.only)).flatMap((screen) => Object.keys(DEVICES).map((device) => [screen, device]))
const failures = []
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await shoot(browser, ...job).catch((error) => failures.push(`${job[0][0]} ${job[1]}: ${error.message.split('\n')[0]}`))
  }),
)
await browser.close()
for (const server of Object.values(servers)) server.close()
await rm(work, { recursive: true, force: true })
if (failures.length > 0) {
  console.error(failures.join('\n'))
  process.exitCode = 1
}
