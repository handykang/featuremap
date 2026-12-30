import { mkdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadFeatureMap, resolveTarget, type Replay } from '@featuremap/schema'
import { resolveAssetPath } from '../bundle.js'
import { loadCaptureConfig } from '../capture/config.js'
import { startDevServer } from '../dev-server.js'
import { requirePath, UsageError, type CliIo } from '../io.js'
import { startEncoder } from '../replay/encoder.js'
import { filmReplay } from '../replay/film.js'
import { chooseMapLanguage } from '../translations.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const MAX_FPS = 60
const MIN_SIDE = 320
const MAX_SIDE = 3840

function chooseReplay(replays: readonly Replay[], requested: string | undefined): Replay {
  const ids = replays.map(({ id }) => id).join(', ')
  if (replays.length === 0) throw new UsageError('featuremap video: this map has no replays. Run featuremap record first.')
  if (requested === undefined && replays.length > 1) throw new UsageError(`featuremap video: choose one with --replay (known: ${ids})`)
  const chosen = requested === undefined ? replays[0] : replays.find(({ id }) => id === requested)
  if (!chosen) throw new UsageError(`featuremap video: unknown --replay "${requested}" (known: ${ids})`)
  return chosen
}

export function parseSize(value: string): { width: number; height: number } {
  const [width = 0, height = 0] = /^\d+x\d+$/.test(value) ? value.split('x').map(Number) : []
  const isUsable = [width, height].every((side) => side >= MIN_SIDE && side <= MAX_SIDE && side % 2 === 0)
  if (!isUsable) {
    throw new UsageError(`--size must be even numbers from ${MIN_SIDE} to ${MAX_SIDE}, such as 1920x1080 (got "${value}")`)
  }
  return { width, height }
}

function parseFps(value: string): number {
  const fps = Number(value)
  if (!Number.isInteger(fps) || fps < 1 || fps > MAX_FPS) {
    throw new UsageError(`--fps must be a whole number from 1 to ${MAX_FPS} (got "${value}")`)
  }
  return fps
}

function parseTheme(value: string): 'light' | 'dark' {
  if (value === 'light' || value === 'dark') return value
  throw new UsageError(`--theme must be "light" or "dark" (got "${value}")`)
}

export async function videoCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      replay: { type: 'string' },
      out: { type: 'string', short: 'o' },
      size: { type: 'string', default: '1920x1080' },
      fps: { type: 'string', default: '30' },
      theme: { type: 'string', default: 'light' },
      lang: { type: 'string' },
      ffmpeg: { type: 'string', default: 'ffmpeg' },
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'video'))
  const size = parseSize(values.size)
  const fps = parseFps(values.fps)
  const theme = parseTheme(values.theme)
  const document = await loadFeatureMap(target)
  const language = chooseMapLanguage(values.lang, document, 'video')
  const { root } = await resolveTarget(target)
  const replay = chooseReplay(document.replays ?? [], values.replay)
  const out = path.resolve(io.cwd, values.out ?? `${replay.id}.mp4`)
  if (path.extname(out).toLowerCase() !== '.mp4') throw new UsageError(`featuremap video: --out must end in .mp4 (got "${values.out}")`)

  const recording = resolveAssetPath(root, replay.video)
  const hasRecording = recording !== null && (await stat(recording).then((info) => info.isFile(), () => false))
  if (!hasRecording) throw new UsageError(`featuremap video: missing recording ${replay.video}. Run featuremap record again.`)

  const { launchOptions } = await loadCaptureConfig(root, undefined, 'video')
  await mkdir(path.dirname(out), { recursive: true })
  const unfinished = `${out}.${process.pid}.tmp`
  const encoder = await startEncoder(values.ffmpeg, fps, unfinished)
  const server = await startDevServer({ target, port: 0, portExplicit: true, host: '127.0.0.1' })
  try {
    const { seconds, frames } = await filmReplay(
      { searchFrom: [root, io.cwd, here], launchOptions },
      { url: `${server.url}/?lang=${language}`, replayId: replay.id, size, fps, theme, onFrame: encoder.write },
    )
    await encoder.finish()
    await rename(unfinished, out)
    io.stdout(`✓ ${replay.id}: ${seconds.toFixed(1)}s, ${frames} frames, saved ${out}\n`)
  } catch (error) {
    encoder.cancel()
    await rm(unfinished, { force: true })
    throw error
  } finally {
    await server.close()
  }
  return 0
}
