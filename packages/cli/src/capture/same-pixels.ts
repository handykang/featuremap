const CHANNELS = 4
const RASTER_NOISE = { step: 1, ratio: 0.002 }
const INVISIBLE_NOISE = { step: 8, ratio: 0.0001 }

export interface PixelDifference {
  pixels: number
  share: number
  largestStep: number
}

function stepAt(before: ArrayLike<number>, after: ArrayLike<number>, pixel: number): number {
  let step = 0
  for (let channel = 0; channel < CHANNELS; channel += 1) {
    step = Math.max(step, Math.abs(before[pixel + channel]! - after[pixel + channel]!))
  }
  return step
}

export function hasSamePixels(before: ArrayLike<number>, after: ArrayLike<number>): boolean {
  if (before.length !== after.length) return false
  const pixels = after.length / CHANNELS
  const allowedRasterPixels = Math.floor(pixels * RASTER_NOISE.ratio)
  const allowedInvisiblePixels = Math.floor(pixels * INVISIBLE_NOISE.ratio)
  let rasterPixels = 0
  let invisiblePixels = 0
  for (let pixel = 0; pixel < after.length; pixel += CHANNELS) {
    const step = stepAt(before, after, pixel)
    if (step === 0) continue
    if (step > INVISIBLE_NOISE.step) return false
    if (step > RASTER_NOISE.step) invisiblePixels += 1
    else rasterPixels += 1
    if (rasterPixels > allowedRasterPixels || invisiblePixels > allowedInvisiblePixels) return false
  }
  return true
}

export function findSmallDifference(
  before: ArrayLike<number>,
  after: ArrayLike<number>,
  maxDiffPixels: number,
): PixelDifference | null {
  if (before.length !== after.length) return null
  const total = after.length / CHANNELS
  const allowedRasterPixels = Math.floor(total * RASTER_NOISE.ratio)
  let rasterPixels = 0
  let pixels = 0
  let largestStep = 0
  for (let pixel = 0; pixel < after.length; pixel += CHANNELS) {
    const step = stepAt(before, after, pixel)
    if (step === 0) continue
    if (step > RASTER_NOISE.step) pixels += 1
    else rasterPixels += 1
    if (pixels > maxDiffPixels || rasterPixels > allowedRasterPixels) return null
    largestStep = Math.max(largestStep, step)
  }
  return { pixels, share: pixels / total, largestStep }
}
