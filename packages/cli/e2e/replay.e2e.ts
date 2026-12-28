import { execFileSync } from 'node:child_process'
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import { chromium } from 'playwright'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadEveryImage } from '../src/capture/in-page.js'
import { recordCommand } from '../src/commands/record.js'
import { videoCommand } from '../src/commands/video.js'
import { startSite, type Site } from './site.js'

const FAKE_FFMPEG = `#!/usr/bin/env node
const chunks = []
process.stdin.on('data', (chunk) => chunks.push(chunk)).on('end', () => {
  const input = Buffer.concat(chunks)
  const signature = Buffer.from('89504e470d0a1a0a', 'hex')
  const frames = []
  for (let at = input.indexOf(signature); at !== -1; at = input.indexOf(signature, at + 1)) {
    frames.push([input.readUInt32BE(at + 16), input.readUInt32BE(at + 20)])
  }
  require('node:fs').writeFileSync(process.argv.at(-1), JSON.stringify(frames))
})
`

let site: Site

beforeAll(async () => {
  const playwright = path.join(path.dirname(createRequire(import.meta.url).resolve('playwright/package.json')), 'cli.js')
  execFileSync(process.execPath, [playwright, 'install', 'ffmpeg'])
  site = await startSite()
})
afterAll(() => site.close())

async function makeMap(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-replay-e2e-'))
  const document = {
    schemaVersion: '1.0',
    meta: { name: 'E2E', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
    flows: [
      {
        id: 'main',
        title: 'Main',
        cards: [{ id: 'form', title: 'Form' }, { id: 'done', title: 'Done' }],
        edges: [{ from: 'form', to: 'done' }],
      },
    ],
  }
  await writeFile(path.join(root, 'featuremap.json'), JSON.stringify(document))
  await writeFile(
    path.join(root, 'featuremap.capture.mjs'),
    `export default {
      launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL },
      replays: { join: { title: 'Join', path: '/join', viewport: { width: 640, height: 400 }, steps: [
        { card: 'form', title: 'Name', type: (page) => page.getByLabel('name'), value: 'Kim' },
        { card: 'form', title: 'Password', type: (page) => page.getByLabel('secret'), value: 'hunter2' },
        { card: 'form', title: 'Photo', chooseFiles: (page) => page.getByLabel('photo'), files: [{ name: 'me.png', mimeType: 'image/png', buffer: Buffer.from('x') }] },
        { card: 'done', title: 'Finish', click: (page) => page.getByRole('button', { name: 'Finish' }) },
      ] } },
    }`,
  )
  await writeFile(path.join(root, 'ffmpeg'), FAKE_FFMPEG)
  await chmod(path.join(root, 'ffmpeg'), 0o755)
  return root
}

it('records an app and films the map while the recording plays on it', async () => {
  const root = await makeMap()
  const io = { stdout: () => undefined, stderr: () => undefined, now: () => new Date('2026-12-27T00:00:00Z'), cwd: root }

  await recordCommand(['featuremap.json', '--base-url', site.url], io)
  const [replay] = (await loadFeatureMap(path.join(root, 'featuremap.json'))).replays ?? []
  await videoCommand(['featuremap.json', '--out', 'join.mp4', '--size', '640x360', '--fps', '2', '--ffmpeg', path.join(root, 'ffmpeg')], io)

  expect(replay!.steps.map(({ action }) => ('value' in action ? action.value : 'files' in action ? action.files : action.type))).toEqual([
    'Kim',
    '•••••••',
    ['me.png'],
    'click',
  ])
  const frames = JSON.parse(await readFile(path.join(root, 'join.mp4'), 'utf8')) as number[][]
  expect(frames.length).toBeGreaterThan(replay!.steps.at(-1)!.endsAt)
  expect(new Set(frames.map(String))).toEqual(new Set(['640,360']))
})

it('loads the images outside the picture before filming, so that the camera never reaches an empty card', async ({ onTestFinished }) => {
  const browser = await chromium.launch({ channel: process.env.FEATUREMAP_E2E_CHANNEL })
  onTestFinished(() => browser.close())
  const page = await browser.newPage()
  await page.route('**/far.svg', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200))
    await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' })
  })
  await page.goto(site.url)
  await page.setContent('<div style="height: 20000px"></div><img loading="lazy" src="/far.svg">')
  const widthOfFarImage = () => page.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)
  expect(await widthOfFarImage()).toBe(0)

  await page.waitForFunction(loadEveryImage)

  expect(await widthOfFarImage()).toBe(8)
})

it('goes on writing at the end of the text with append, and replaces it without', async () => {
  const root = await makeMap()
  const step = (field: string, value: string, append: boolean) =>
    `{ card: 'form', title: '${field}', type: (page) => page.getByLabel('${field}'), value: '${value}', append: ${append} }`
  await writeFile(
    path.join(root, 'featuremap.capture.mjs'),
    `import { writeFileSync } from 'node:fs'
    export default {
      launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL },
      replays: { notes: { title: 'Notes', path: '/notes', viewport: { width: 640, height: 400 }, steps: [
        ${step('plain', '!', true)}, ${step('rich', '?', true)}, ${step('one line', '새 글', false)},
        { card: 'done', title: 'Done', click: (page) => page.getByRole('button'), after: async (page) => writeFileSync(${JSON.stringify(path.join(root, 'written.txt'))}, await page.title()) },
      ] } },
    }`,
  )
  const io = { stdout: () => undefined, stderr: () => undefined, now: () => new Date('2026-12-27T00:00:00Z'), cwd: root }

  await recordCommand(['featuremap.json', '--base-url', site.url], io)

  expect((await readFile(path.join(root, 'written.txt'), 'utf8')).replace(/\s+/g, ' ')).toBe('첫 줄 둘째 줄!|새 글|문단 하나 문단 둘?')
})

interface Typing {
  selector: string
  value: string
  append?: boolean
}

async function recordTyping(typings: Typing[]) {
  const root = await makeMap()
  const written = path.join(root, 'written.json')
  const steps = typings.map(
    ({ selector, ...typing }) =>
      `{ card: 'form', title: 'Type', type: (page) => page.locator(${JSON.stringify(selector)}), ...${JSON.stringify(typing)} }`,
  )
  await writeFile(
    path.join(root, 'featuremap.capture.mjs'),
    `import { writeFileSync } from 'node:fs'
    export default {
      launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL },
      replays: { editor: { title: 'Editor', path: '/editor', viewport: { width: 640, height: 640 }, steps: [
        ${steps.join(',\n')},
        { card: 'done', title: 'Done', click: (page) => page.getByRole('button'), after: async (page) => writeFileSync(${JSON.stringify(written)}, await page.title()) },
      ] } },
    }`,
  )
  const io = { stdout: () => undefined, stderr: () => undefined, now: () => new Date('2026-12-27T00:00:00Z'), cwd: root }
  await recordCommand(['featuremap.json', '--base-url', site.url], io)
  return JSON.parse(await readFile(written, 'utf8')) as string[]
}

it.concurrent('writes in the paragraph a step points at, not elsewhere in the editor', async () => {
  const written = await recordTyping([
    { selector: '#editor p:nth-child(1)', value: ' 하나', append: true },
    { selector: '#editor p:nth-child(2)', value: '!', append: true },
    { selector: '#editor p:nth-child(3)', value: 'New' },
    { selector: '#editor p:nth-child(4)', value: '?', append: true },
    { selector: '#editor p:nth-child(5)', value: 'Was empty', append: true },
  ])

  expect(written.slice(0, 6)).toEqual(['First 하나', 'Second bold!', 'New', 'Ask @Kim?', 'Was empty', 'Last'])
})

it.concurrent('still writes through a whole editor, its frame, a label and a form that empties itself', async () => {
  const written = await recordTyping([
    { selector: '#editor', value: '1', append: true },
    { selector: '#frame', value: '2', append: true },
    { selector: '#mail', value: '.kr', append: true },
    { selector: '#code', value: '7' },
    { selector: '#message', value: 'Hi\n' },
  ])

  expect(written.slice(5)).toEqual(['Last12', 'a@example.com.kr', '7', 'Hi'])
})

it.concurrent('starts a new paragraph after the one a step points at', async () => {
  const written = await recordTyping([{ selector: '#editor p:nth-child(1)', value: '\nNext', append: true }])

  expect(written.slice(0, 3)).toEqual(['First', 'Next', 'Second bold'])
})

it.concurrent('goes on when typing leads to another page', async () => {
  const written = await recordTyping([{ selector: '#search', value: 'Hi\n' }])

  expect(written).toContain('First')
})

it.concurrent.each(['#locked', '#deaf p'])('fails a step that leaves the text of %s as it was', async (selector) => {
  await expect(recordTyping([{ selector, value: 'x', append: true }])).rejects.toThrow(/step 1 "Type": the text did not change/)
})
