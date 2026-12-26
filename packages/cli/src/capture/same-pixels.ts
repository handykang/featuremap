const CHANNELS = 4
const INVISIBLE_CHANNEL_STEP = 8
const NOISY_PIXEL_RATIO = 0.0001

export function hasSamePixels(before: ArrayLike<number>, after: ArrayLike<number>): boolean {
  if (before.length !== after.length) return false
  const allowedPixels = Math.floor((after.length / CHANNELS) * NOISY_PIXEL_RATIO)
  let noisyPixels = 0
  for (let pixel = 0; pixel < after.length; pixel += CHANNELS) {
    let step = 0
    for (let channel = 0; channel < CHANNELS; channel += 1) {
      step = Math.max(step, Math.abs(before[pixel + channel]! - after[pixel + channel]!))
    }
    if (step > INVISIBLE_CHANNEL_STEP) return false
    if (step > 0) noisyPixels += 1
    if (noisyPixels > allowedPixels) return false
  }
  return true
}
