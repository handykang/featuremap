const CHANNELS = 4
const RASTER_NOISE = { step: 1, ratio: 0.002 }
const INVISIBLE_NOISE = { step: 8, ratio: 0.0001 }

export function hasSamePixels(before: ArrayLike<number>, after: ArrayLike<number>): boolean {
  if (before.length !== after.length) return false
  const pixels = after.length / CHANNELS
  const allowedRasterPixels = Math.floor(pixels * RASTER_NOISE.ratio)
  const allowedInvisiblePixels = Math.floor(pixels * INVISIBLE_NOISE.ratio)
  let rasterPixels = 0
  let invisiblePixels = 0
  for (let pixel = 0; pixel < after.length; pixel += CHANNELS) {
    let step = 0
    for (let channel = 0; channel < CHANNELS; channel += 1) {
      step = Math.max(step, Math.abs(before[pixel + channel]! - after[pixel + channel]!))
    }
    if (step === 0) continue
    if (step > INVISIBLE_NOISE.step) return false
    if (step > RASTER_NOISE.step) invisiblePixels += 1
    else rasterPixels += 1
    if (rasterPixels > allowedRasterPixels || invisiblePixels > allowedInvisiblePixels) return false
  }
  return true
}
