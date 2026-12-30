import type { Size } from '../../model/minimap'
import { breathe } from './breathe'
import { writeMp4, type VideoSample } from './mp4'
import { createFilmPainter, type FilmLook } from './painter'
import type { SavingOptions } from './save-gif'

const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640032', 'avc1.4d0032', 'avc1.42e032']
const FRAMES_PER_SECOND = 30
const SECONDS_PER_KEY_FRAME = 4
const BITRATE = 3_000_000
const SCALE = 1.6
const MAX_WAITING_FRAMES = 6
const MACROBLOCK = 16

const toWholeBlocks = (length: number) => Math.round((length * SCALE) / MACROBLOCK) * MACROBLOCK

export function videoSize({ width, height }: Size): Size {
  return { width: toWholeBlocks(width), height: toWholeBlocks(height) }
}

async function chooseConfig({ width, height }: Size): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null
  for (const codec of CODECS) {
    const config: VideoEncoderConfig = { codec, width, height, bitrate: BITRATE, framerate: FRAMES_PER_SECOND, latencyMode: 'quality', avc: { format: 'avc' } }
    const support = await VideoEncoder.isConfigSupported(config).catch(() => null)
    if (support?.supported) return config
  }
  return null
}

export async function canSaveMp4(size: Size): Promise<boolean> {
  return (await chooseConfig(videoSize(size))) !== null
}

export async function saveMp4(look: FilmLook, { signal, onProgress }: SavingOptions): Promise<Blob> {
  const size = videoSize(look.film)
  const config = await chooseConfig(size)
  if (!config) throw new Error('This browser cannot encode H.264')
  const painter = createFilmPainter(look, SCALE)
  const page = document.createElement('canvas')
  Object.assign(page, size)
  const pageContext = page.getContext('2d', { alpha: false })
  if (!pageContext) throw new Error('This browser cannot draw on a canvas')
  pageContext.fillStyle = look.theme.frameFill
  pageContext.fillRect(0, 0, size.width, size.height)
  const left = Math.round((size.width - painter.canvas.width) / 2)
  const top = Math.round((size.height - painter.canvas.height) / 2)

  const samples: VideoSample[] = []
  let codec: Uint8Array | null = null
  let failure: Error | null = null
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      samples.push({ data, timestamp: chunk.timestamp, isKey: chunk.type === 'key' })
      const description = metadata?.decoderConfig?.description
      if (description) codec ??= ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength).slice() : new Uint8Array(description as ArrayBuffer).slice()
    },
    error: (error) => {
      failure = error
    },
  })
  const stopOnFailure = () => {
    if (failure) throw failure
  }

  try {
    encoder.configure(config)
    const frameCount = Math.round(look.film.seconds * FRAMES_PER_SECOND)
    for (let index = 0; index < frameCount; index += 1) {
      painter.paint(index / FRAMES_PER_SECOND)
      pageContext.drawImage(painter.canvas, left, top)
      const frame = new VideoFrame(page, {
        timestamp: Math.round((index * 1e6) / FRAMES_PER_SECOND),
        duration: Math.round(1e6 / FRAMES_PER_SECOND),
      })
      encoder.encode(frame, { keyFrame: index % (SECONDS_PER_KEY_FRAME * FRAMES_PER_SECOND) === 0 })
      frame.close()
      do {
        await breathe(signal)
        stopOnFailure()
      } while (encoder.encodeQueueSize > MAX_WAITING_FRAMES)
      onProgress((index + 1) / frameCount)
    }
    await encoder.flush()
    stopOnFailure()
    signal.throwIfAborted()
    if (!codec || samples.length !== frameCount) throw new Error('The encoder left out some frames')
    return writeMp4({ ...size, codec, samples, framesPerSecond: FRAMES_PER_SECOND })
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}
