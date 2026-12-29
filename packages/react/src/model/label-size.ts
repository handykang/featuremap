const FONT_SIZE = 12
const SMALLEST_ON_SCREEN = 9.6
const STEP = 1.03

export function labelScaleAt(zoom: number): number {
  const needed = SMALLEST_ON_SCREEN / (FONT_SIZE * zoom)
  return needed <= 1 ? 1 : STEP ** Math.ceil(Math.log(needed) / Math.log(STEP) - 1e-9)
}
