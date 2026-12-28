import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { captureCommand, type CaptureResult } from '../src/commands/capture.js'
import { startSite, type Site } from './site.js'

let site: Site

beforeAll(async () => {
  site = await startSite()
})
afterAll(() => site.close())
interface CardInput {
  id: string
  path: string
  image?: string
}

async function makeWorkspace() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-capture-e2e-'))
  const file = path.join(root, 'featuremap.json')

  async function writeMap(cards: CardInput[], captureConfig = '{}'): Promise<void> {
    const columns = [
      { key: 'web', label: 'Web', kind: 'web' },
      { key: 'phone', label: 'Phone', kind: 'web', frame: 'mobile' },
    ]
    const document = {
      schemaVersion: '1.0',
      meta: { name: 'E2E', lang: 'ko', frame: 'desktop', currentVersion: '1.0.0', columns },
      flows: [
        {
          id: 'main',
          title: 'Main',
          cards: cards.map(({ id, ...view }) => ({ id, title: id, views: { web: view, phone: { path: view.path } } })),
        },
      ],
    }
    await writeFile(file, JSON.stringify(document, null, 2))
    await writeFile(
      path.join(root, 'featuremap.capture.mjs'),
      `export default { launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL }, ...${captureConfig} }`,
    )
  }

  async function capture(...argv: string[]) {
    let stdout = ''
    const io = {
      stdout: (text: string) => (stdout += text),
      stderr: () => undefined,
      now: () => new Date('2026-12-26T00:00:00Z'),
      cwd: root,
    }
    const code = await captureCommand([file, '--base-url', site.url, '--json', ...argv], io)
    const { results } = JSON.parse(stdout) as { results: CaptureResult[] }
    return { code, results, statuses: results.map(({ status }) => status) }
  }

  async function readShots(): Promise<Record<string, string>> {
    const directory = path.join(root, 'shots')
    const names = await readdir(directory)
    return Object.fromEntries(
      await Promise.all(names.map(async (name) => [name, (await readFile(path.join(directory, name))).toString('base64')])),
    )
  }

  return { writeMap, capture, readShots }
}

describe.concurrent('capture in a real browser', () => {
  it('takes identical desktop and phone shots of a lively page twice', async () => {
    const { writeMap, capture, readShots } = await makeWorkspace()
    await writeMap([{ id: 'lively', path: '/lively' }])
    await capture()
    const first = await readShots()

    await writeMap([{ id: 'lively', path: '/lively' }])
    await capture()
    const second = await readShots()

    expect(second['lively-web-2.png']).toBe(first['lively-web.png'])
    expect(second['lively-phone-2.png']).toBe(first['lively-phone.png'])
    expect((await capture()).statuses).toEqual(['unchanged', 'unchanged'])
  })

  it('saves only the screen that changed, also as WebP', async () => {
    const { writeMap, capture, readShots } = await makeWorkspace()
    const cards = [
      { id: 'home', path: '/', image: 'shots/home.webp' },
      { id: 'login', path: '/login', image: 'shots/login.webp' },
    ]
    await writeMap(cards)
    await capture('--column', 'web')
    const before = await readShots()

    site.title.text = '새 첫 화면'
    const { statuses } = await capture('--column', 'web')

    expect(statuses).toEqual(['saved', 'unchanged'])
    const after = await readShots()
    expect(after['login.webp']).toBe(before['login.webp'])
    expect(after['home.webp']).not.toBe(before['home.webp'])
    expect(Buffer.from(after['home.webp']!, 'base64').subarray(8, 12).toString()).toBe('WEBP')
  })

  it('sees through one-step color noise but not through a tiny real change', async () => {
    const { writeMap, capture } = await makeWorkspace()
    await writeMap([
      { id: 'shimmer', path: '/shimmer' },
      { id: 'detail', path: '/detail' },
    ])
    const captureWith = async (html: string) => {
      site.detail.html = html
      return (await capture('--column', 'web')).statuses
    }

    const statuses = [
      await captureWith('<p style="font-size:12px">남은 사진 11장</p>'),
      await captureWith('<p style="font-size:12px">남은 사진 11장</p>'),
      await captureWith('<p style="font-size:12px">남은 사진 1l장</p>'),
      await captureWith('<p style="font-size:12px;box-shadow:0 1px #f4f4f4">남은 사진 1l장</p>'),
    ]

    expect(statuses).toEqual([
      ['saved', 'saved'],
      ['unchanged', 'unchanged'],
      ['unchanged', 'saved'],
      ['unchanged', 'saved'],
    ])
  })

  it('follows stepTimeout and reducedMotion from the config', async () => {
    const { writeMap, capture } = await makeWorkspace()
    const waitForText = (text: string) => `{ path: '/motion', afterOpen: ({ page }) => page.getByText('${text}').waitFor() }`
    const cards = ['calm', 'moving', 'hasty', 'patient'].map((id) => ({ id, path: '/motion' }))
    await writeMap(
      cards,
      `{ cards: {
        calm: ${waitForText('줄임')},
        moving: { ...${waitForText('그대로')}, reducedMotion: 'no-preference' },
        hasty: { ...${waitForText('도착')}, stepTimeout: 100 },
        patient: { ...${waitForText('도착')}, stepTimeout: 5000 },
      } }`,
    )

    const { results } = await capture('--column', 'web')

    expect(results.map((result) => ('reason' in result ? result.reason : result.status))).toEqual([
      'saved',
      'saved',
      expect.stringMatching(/Timeout 100ms/),
      'saved',
    ])
  })

  it('runs the steps a card needs before the shot', async () => {
    const { writeMap, capture, readShots } = await makeWorkspace()
    const steps = `{ cards: { picked: { afterOpen: ({ page }) => page.getByRole('button').click() } } }`
    await writeMap([{ id: 'plain', path: '/picker' }, { id: 'picked', path: '/picker' }], steps)

    await capture('--column', 'web')

    const shots = await readShots()
    expect(shots['picked-web.png']).not.toBe(shots['plain-web.png'])
  })

  it('waits for data that arrives after the page', async () => {
    const cards = [{ id: 'slow', path: '/slow' }]
    const byDefault = await makeWorkspace()
    await byDefault.writeMap(cards)
    const withWaitFor = await makeWorkspace()
    await withWaitFor.writeMap(cards, `{ waitFor: 'text=다 불러왔어요' }`)

    await byDefault.capture('--column', 'web')
    await withWaitFor.capture('--column', 'web')

    expect(await byDefault.readShots()).toEqual(await withWaitFor.readShots())
  })

  it('explains each failure and still captures the rest', async () => {
    const { writeMap, capture } = await makeWorkspace()
    await writeMap(
      [
        { id: 'missing', path: '/nope' },
        { id: 'members', path: '/members' },
        { id: 'restless', path: '/restless' },
        { id: 'broken', path: '/login' },
        { id: 'login', path: '/login' },
      ],
      `{ cards: { broken: { afterOpen: () => { throw new Error('no such button') } } } }`,
    )

    const { code, results } = await capture('--column', 'web')

    expect(code).toBe(1)
    expect(results.map((result) => ('reason' in result ? result.reason : result.status))).toEqual([
      expect.stringMatching(/^HTTP 404/),
      expect.stringMatching(/^redirected to .*\/login/),
      expect.stringMatching(/keeps changing/),
      'no such button',
      'saved',
    ])
  })

  it.each(['mask', 'hide'])('captures a moving part once %s covers it', async (option) => {
    const { writeMap, capture } = await makeWorkspace()
    await writeMap([{ id: 'restless', path: '/restless' }], `{ ${option}: ['#count'] }`)

    expect((await capture('--column', 'web')).statuses).toEqual(['saved'])
  })
})
