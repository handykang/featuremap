import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { loadFeatureMap, type Replay } from '@featuremap/schema'
import { beforeEach, describe, expect, it } from 'vitest'
import { loadBundle } from '../src/bundle.js'
import { parseCaptureConfig, type CaptureConfig } from '../src/capture/config.js'
import { recordCommand } from '../src/commands/record.js'
import { parseSize, videoCommand } from '../src/commands/video.js'
import { startEncoder } from '../src/replay/encoder.js'
import { layoutFor } from '../src/replay/film.js'
import { findMissingConnections, fitToVideo, planRecordings } from '../src/replay/plan.js'
import { explainScreencastFailure, startScreencast, type Recording } from '../src/replay/recorder.js'

const CONFIG = `export default {
  baseUrl: 'http://localhost:3000',
  replays: {
    buy: {
      title: 'Buy',
      path: '/shop',
      steps: [
        { card: 'home', title: 'Open', click: (page) => page.locator('a') },
        { card: 'cart', title: 'Pay', click: (page) => page.locator('button') },
      ],
    },
  },
}`

const RECORDING: Recording = {
  video: Buffer.from('webm'),
  size: { width: 1280, height: 800 },
  steps: [
    { card: 'home', title: 'Open', startsAt: 0, endsAt: 2, action: { type: 'click', at: 1, x: 0.5, y: 0.5 } },
    { card: 'cart', title: 'Pay', startsAt: 3, endsAt: 5, action: { type: 'click', at: 4, x: 0.5, y: 0.5 } },
  ],
}

const meta = { name: 'Shop', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] }
const flow = {
  id: 'main',
  title: 'Main',
  cards: [{ id: 'home', title: 'Home' }, { id: 'cart', title: 'Cart' }],
  edges: [{ from: 'home', to: 'cart' }],
}

let root: string

async function writeJson(relative: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true })
  await writeFile(path.join(root, relative), `${JSON.stringify(value, null, 2)}\n`)
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-replay-'))
  await writeJson('featuremap.config.json', { schemaVersion: '1.0', meta })
  await writeJson('flows/main.json', flow)
  await writeFile(path.join(root, 'featuremap.capture.mjs'), CONFIG)
})

function makeIo() {
  const output = { stdout: '', stderr: '' }
  return {
    output,
    io: {
      stdout: (text: string) => (output.stdout += text),
      stderr: (text: string) => (output.stderr += text),
      now: () => new Date('2026-12-27T00:00:00Z'),
      cwd: root,
    },
  }
}

const record = (target = root, ...argv: string[]) => recordCommand([target, ...argv], makeIo().io, async () => RECORDING)

describe('featuremap record', () => {
  it('saves the video and its steps next to a multi-file map', async () => {
    await record()

    expect((await loadFeatureMap(root)).replays).toEqual([
      { id: 'buy', title: 'Buy', video: 'replays/buy.webm', recordedAt: '2026-12-27', size: RECORDING.size, steps: RECORDING.steps },
    ])
    expect(await readFile(path.join(root, 'replays/buy.webm'), 'utf8')).toBe('webm')
    expect((await loadBundle(root)).assets).toContain('replays/buy.webm')
  })

  it('writes into a single-file map and replaces the earlier recording', async () => {
    await writeJson('map.json', { schemaVersion: '1.0', meta, flows: [flow] })
    const file = path.join(root, 'map.json')

    await record(file)
    await record(file)

    expect((await loadFeatureMap(file)).replays).toHaveLength(1)
  })

  it.each([
    [['--replay', 'nope'], /unknown --replay "nope" \(known: buy\)/],
    [['--base-url', 'ftp://x'], /must be an http\(s\) URL/],
  ])('explains %j', async (argv, message) => {
    await expect(record(root, ...argv)).rejects.toThrow(message)
  })

  it('points out cards that no connection joins', async () => {
    const document = await loadFeatureMap(root)
    const config = parseCaptureConfig((await import(path.join(root, 'featuremap.capture.mjs'))).default, 'config')
    const [plan] = planRecordings(document, config, [], undefined)
    const unconnected = { ...document, flows: document.flows.map((each) => ({ ...each, edges: [] })) }

    expect(plan).toMatchObject({ url: 'http://localhost:3000/shop', column: 'web' })
    expect(findMissingConnections(document, plan!)).toEqual([])
    expect(findMissingConnections(unconnected, plan!)).toEqual([{ replayId: 'buy', from: 'home', to: 'cart' }])
  })

  const target = () => null

  it.each([
    ['no action', { card: 'home', title: 'x' }],
    ['two actions', { card: 'home', title: 'x', click: target, chooseFiles: target, files: ['a'] }],
    ['typing without a value', { card: 'home', title: 'x', type: target }],
    ['choosing no files', { card: 'home', title: 'x', chooseFiles: target, files: [] }],
  ])('rejects a step with %s', (_, step) => {
    const config = { replays: { buy: { title: 'Buy', steps: [step] } } } as unknown as CaptureConfig
    expect(() => parseCaptureConfig(config, 'config')).toThrow(/must have card, title and one of/)
  })

  it.each([
    [{ width: 1120, height: 700 }, 1.25, { width: 1400, height: 870 }],
    [{ width: 1280, height: 800 }, 1, { width: 1280, height: 800 }],
    [{ width: 391, height: 845 }, 1, { width: 390, height: 844 }],
  ])('trims %o at %sx to a size video can hold', (viewport, deviceScaleFactor, size) => {
    const settings = { viewport, deviceScaleFactor } as Parameters<typeof fitToVideo>[0]
    expect(fitToVideo(settings).size).toEqual(size)
  })
})

describe('screencast failure', () => {
  it('gives up with a clear message when the first frame never comes', async () => {
    const page = { screencast: { start: async () => undefined } } as unknown as Parameters<typeof startScreencast>[0]

    await expect(startScreencast(page, 'screen.webm', RECORDING.size, 10)).rejects.toThrow(/gave up after 0\.01s waiting for the first frame/)
  })

  it('says what to install when only a system browser is there', () => {
    const missing = new Error("screencast.start: Executable doesn't exist at /cache/ffmpeg-1013/ffmpeg-linux")
    const other = new Error('Target closed')

    expect(String(explainScreencastFailure(missing))).toMatch(/npx playwright install ffmpeg/)
    expect(explainScreencastFailure(other)).toBe(other)
  })
})

describe('featuremap video', () => {
  const video = (...argv: string[]) => videoCommand([root, ...argv], makeIo().io)

  it('asks for a recording first', async () => {
    await expect(video()).rejects.toThrow(/Run featuremap record first/)
  })

  it('needs the recorded file', async () => {
    await writeJson('replays/buy.json', { id: 'buy', title: 'Buy', video: 'replays/buy.webm', size: RECORDING.size, steps: RECORDING.steps } satisfies Replay)

    await expect(video()).rejects.toThrow(/missing recording replays\/buy\.webm/)
  })

  it.each([
    [['--out', 'a.gif'], /must end in \.mp4/],
    [['--replay', 'nope'], /unknown --replay "nope" \(known: buy\)/],
    [['--fps', '0'], /--fps/],
    [['--theme', 'blue'], /--theme/],
    [['--ffmpeg', '/nowhere/ffmpeg'], /needs ffmpeg[\s\S]*brew install ffmpeg/],
  ])('explains %j', async (argv, message) => {
    await record()
    await expect(video(...argv)).rejects.toThrow(message)
  })

  it.each(['1921x1080', '100x100', '1920', '9999x1080', 'axb'])('rejects the size %s', (size) => {
    expect(() => parseSize(size)).toThrow(/--size/)
  })

  it.each([
    [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }],
    [{ width: 1080, height: 1920 }, { width: 720, height: 1280 }],
    [{ width: 1080, height: 1080 }, { width: 720, height: 720 }],
  ])('lays out %o like a %o window', (size, viewport) => {
    expect(layoutFor(size).viewport).toEqual(viewport)
  })

  it('passes on what ffmpeg said when it fails', async () => {
    const ffmpeg = path.join(root, 'ffmpeg')
    await writeFile(ffmpeg, '#!/bin/sh\necho "Unknown encoder libx264" >&2\nexit 1\n')
    await chmod(ffmpeg, 0o755)

    const encoder = await startEncoder(ffmpeg, 30, path.join(root, 'out.mp4'))

    await expect(encoder.finish()).rejects.toThrow(/Unknown encoder libx264/)
  })
})
