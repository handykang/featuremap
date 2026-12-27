import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { UsageError } from '../io.js'

export interface VideoEncoder {
  write: (frame: Buffer) => Promise<void>
  finish: () => Promise<void>
  cancel: () => void
}

const ERROR_LINES = 6
const TV_RANGE_BT709 = 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p'
const INSTALL_HINT = 'macOS: brew install ffmpeg · Ubuntu: sudo apt install ffmpeg · Windows: winget install ffmpeg'

export function encoderArguments(fps: number, out: string): string[] {
  return [
    ...['-y', '-loglevel', 'error'],
    ...['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-'],
    ...['-vf', TV_RANGE_BT709, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18'],
    ...['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
    ...['-movflags', '+faststart', '-f', 'mp4', out],
  ]
}

export async function startEncoder(ffmpeg: string, fps: number, out: string): Promise<VideoEncoder> {
  const child = spawn(ffmpeg, encoderArguments(fps, out), { stdio: ['pipe', 'ignore', 'pipe'] })
  let errors = ''
  child.stderr.on('data', (chunk: Buffer) => (errors += chunk.toString()))
  child.stdin.on('error', () => undefined)
  const closed = new Promise<number | null>((resolve) => child.once('close', resolve))
  await once(child, 'spawn').catch(() => {
    throw new UsageError(`featuremap video needs ffmpeg to write an H.264 mp4, and "${ffmpeg}" could not be started.\n${INSTALL_HINT}`)
  })

  const failure = () => new UsageError(`featuremap video: ffmpeg failed\n${errors.trim().split('\n').slice(-ERROR_LINES).join('\n')}`)
  return {
    write: async (frame) => {
      if (child.exitCode !== null) throw failure()
      if (child.stdin.write(frame)) return
      await Promise.race([once(child.stdin, 'drain'), closed])
    },
    finish: async () => {
      child.stdin.end()
      if ((await closed) !== 0) throw failure()
    },
    cancel: () => {
      child.kill()
    },
  }
}
