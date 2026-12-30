import { settledAt } from '../../model/story-film'
import { breathe } from './breathe'
import { GifWriter } from './gif'
import { createFilmPainter, type FilmLook, type FilmPainter } from './painter'

export interface SavingOptions {
  signal: AbortSignal
  onProgress: (share: number) => void
}

export const GIF_WIDTH = { wide: 900, tall: 600 } as const
const FRAME_CENTISECONDS = 8
const BYTES_PER_QUIET_FRAME = 90
const FADE_FRAMES = 3.4
const ZOOM_FRAMES = 6
const MOVING_FRAME_COST = 1.15

function gifScale({ film }: FilmLook): number {
  return (film.width > film.height ? GIF_WIDTH.wide : GIF_WIDTH.tall) / film.width
}

function readPixels({ canvas, context }: FilmPainter): Uint32Array {
  return new Uint32Array(context.getImageData(0, 0, canvas.width, canvas.height).data.buffer)
}

export async function saveGif(look: FilmLook, { signal, onProgress }: SavingOptions): Promise<Blob> {
  const painter = createFilmPainter(look, gifScale(look), true)
  const writer = new GifWriter(painter.canvas)
  const length = Math.round(look.film.seconds * 100)
  for (let at = 0; at < length; at += FRAME_CENTISECONDS) {
    painter.paint(at / 100)
    const pixels = readPixels(painter)
    await breathe(signal)
    writer.addFrame(pixels, Math.min(FRAME_CENTISECONDS, length - at))
    onProgress(Math.min(1, (at + FRAME_CENTISECONDS) / length))
    await breathe(signal)
  }
  return writer.finish()
}

export async function estimateGifBytes(look: FilmLook, signal: AbortSignal): Promise<number> {
  const { film } = look
  const painter = createFilmPainter(look, gifScale(look), true)
  let bytes = (film.seconds * 100 * BYTES_PER_QUIET_FRAME) / FRAME_CENTISECONDS
  for (const index of film.scenes.keys()) {
    await breathe(signal)
    const writer = new GifWriter(painter.canvas)
    painter.paint(settledAt(film, index))
    writer.addFrame(readPixels(painter), 1)
    const movingFrames = index > 0 ? FADE_FRAMES : film.opensWithZoom ? ZOOM_FRAMES : 0
    bytes += writer.byteLength * (1 + movingFrames * MOVING_FRAME_COST)
  }
  return bytes
}
