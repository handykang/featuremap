import { describe, expect, it } from 'vitest'
import { GifWriter } from '../src/lib/film/gif'
import { readGif } from './gif-reader'

const rgb = (r: number, g: number, b: number) => (r | (g << 8) | (b << 16) | (0xff << 24)) >>> 0

type Paint = (x: number, y: number) => number

function picture(width: number, height: number, paint: Paint): Uint32Array {
  return Uint32Array.from({ length: width * height }, (_, at) => paint(at % width, Math.floor(at / width)))
}

const firstDifference = (shown: Uint32Array, wanted: Uint32Array) => shown.findIndex((color, at) => color !== (wanted[at]! & 0xffffff))

async function save(size: { width: number; height: number }, frames: Array<{ paint: Paint; delay: number }>) {
  const writer = new GifWriter(size)
  for (const { paint, delay } of frames) writer.addFrame(picture(size.width, size.height, paint), delay)
  const blob = writer.finish()
  return { blob, gif: await readGif(blob) }
}

const pseudoRandom = (x: number, y: number) => ((x * 374761393 + y * 668265263) ^ (x * y * 1274126177)) >>> 8

describe('a saved GIF', () => {
  it.each([
    { name: 'one color', size: { width: 7, height: 5 }, paint: () => rgb(9, 9, 11) },
    { name: 'one pixel', size: { width: 1, height: 1 }, paint: () => rgb(1, 2, 3) },
    { name: '255 colors in noise', size: { width: 300, height: 200 }, paint: (x: number, y: number) => rgb(pseudoRandom(x, y) % 255, 40, 90) },
    { name: 'long runs that fill the code table', size: { width: 640, height: 360 }, paint: (x: number, y: number) => rgb((x * y) % 120, (x >> 5) % 2, 0) },
  ])('gives back the exact picture: $name', async ({ size, paint }) => {
    const { gif } = await save(size, [{ paint, delay: 8 }])

    expect(gif).toMatchObject({ ...size, repeats: true })
    expect(firstDifference(gif.frames[0]!.pixels, picture(size.width, size.height, paint))).toBe(-1)
  })

  it('stores only the part that changed and still shows the whole picture', async () => {
    const before: Paint = (x) => rgb(x, 20, 20)
    const after: Paint = (x, y) => (x >= 30 && x < 34 && y >= 8 && y < 10 ? rgb(255, 255, 255) : before(x, y))

    const { gif } = await save({ width: 60, height: 40 }, [{ paint: before, delay: 8 }, { paint: after, delay: 8 }])

    expect(gif.frames[1]!.rect).toEqual({ x: 30, y: 8, width: 4, height: 2 })
    expect(firstDifference(gif.frames[1]!.pixels, picture(60, 40, after))).toBe(-1)
  })

  it('keeps one longer frame when nothing changes', async () => {
    const paint: Paint = (x) => rgb(x, 0, 0)

    const { gif } = await save({ width: 20, height: 20 }, [{ paint, delay: 8 }, { paint, delay: 8 }, { paint, delay: 4 }])

    expect(gif.frames.map(({ delay }) => delay)).toEqual([20])
  })

  it('stays close to a picture with far more colors than a GIF can hold', async () => {
    const paint: Paint = (x, y) => rgb(x, y, (x + y) >> 1)

    const { gif } = await save({ width: 256, height: 256 }, [{ paint, delay: 8 }])

    const worst = gif.frames[0]!.pixels.reduce((most, color, at) => {
      const wanted = paint(at % 256, Math.floor(at / 256))
      return Math.max(most, Math.abs((color & 0xff) - (wanted & 0xff)), Math.abs(((color >> 8) & 0xff) - ((wanted >> 8) & 0xff)))
    }, 0)
    expect(worst).toBeLessThan(28)
  })

  it('gives small colored text its color back once a busy scene has faded away', async () => {
    const amber = rgb(180, 83, 9)
    const isText = (x: number, y: number) => y === 3 && x >= 10 && x < 16
    const busy: Paint = (x, y) => (isText(x, y) ? amber : y < 8 ? rgb(244, 245, 247) : rgb(0, pseudoRandom(x, y) % 256, pseudoRandom(y, x) % 256))
    const calm: Paint = (x, y) => (isText(x, y) ? amber : rgb(244, 245, 247))

    const { gif } = await save({ width: 200, height: 120 }, [{ paint: busy, delay: 8 }, { paint: calm, delay: 8 }])

    expect(firstDifference(gif.frames.at(-1)!.pixels, picture(200, 120, calm))).toBe(-1)
  })
})
