import { describe, expect, it } from 'vitest'
import { findSmallDifference, hasSamePixels } from '../src/capture/same-pixels.js'

const PIXELS = 100_000

function repaint(pixelCount: number, step: number): Uint8ClampedArray {
  const image = new Uint8ClampedArray(PIXELS * 4).fill(100)
  for (let pixel = 0; pixel < pixelCount; pixel += 1) image[pixel * 4 + 1] = 100 + step
  return image
}

describe('hasSamePixels', () => {
  it.each([
    ['nothing', 0, 0, true],
    ['a few edge pixels by an invisible step', 10, 8, true],
    ['one pixel by a visible step', 1, 9, false],
    ['scattered pixels by the one step that a GPU adds', 200, 1, true],
    ['a whole area by one step', 201, 1, false],
    ['a faint line by an invisible step', 11, 2, false],
  ])('compares images that differ in %s', (_name, pixelCount, step, expected) => {
    expect(hasSamePixels(repaint(0, 0), repaint(pixelCount, step))).toBe(expected)
  })

  it('treats another size as another screen', () => {
    expect(hasSamePixels(new Uint8Array(4), new Uint8Array(8))).toBe(false)
  })
})

describe('findSmallDifference', () => {
  it.each([
    ['as many pixels as allowed', 50, 40, { pixels: 50, share: 0.0005, largestStep: 40 }],
    ['one pixel more', 51, 40, null],
    ['only GPU noise', 200, 1, { pixels: 0, share: 0, largestStep: 1 }],
    ['a whole area by one step', 201, 1, null],
  ])('measures images that differ in %s', (_name, pixelCount, step, expected) => {
    expect(findSmallDifference(repaint(0, 0), repaint(pixelCount, step), 50)).toEqual(expected)
  })

  it('treats another size as another screen', () => {
    expect(findSmallDifference(new Uint8Array(4), new Uint8Array(8), 50)).toBeNull()
  })
})
