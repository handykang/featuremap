import { expect, it } from 'vitest'
import { indexBoxes, type GrowingBox } from '../src/model/growing-boxes'

const boxAt = (x: number, y: number, size = 40, growth = 0): GrowingBox => ({
  across: { start: x, end: x + size, startGrowth: -growth, endGrowth: growth },
  down: { start: y, end: y + size, startGrowth: -growth, endGrowth: growth },
})

const grownEnds = (box: GrowingBox['across'], scale: number) => [box.start + box.startGrowth * scale, box.end + box.endGrowth * scale] as const

function doMeet(a: GrowingBox, b: GrowingBox, scale: number): boolean {
  return (['across', 'down'] as const).every((way) => {
    const [aStart, aEnd] = grownEnds(a[way], scale)
    const [bStart, bEnd] = grownEnds(b[way], scale)
    return aStart <= bEnd && bStart <= aEnd
  })
}

const scattered = Array.from({ length: 300 }, (_, index) => boxAt(((index * 7919) % 4000) - 2000, ((index * 104_729) % 3000) - 1500, 20 + (index % 9) * 60, index % 13))

it.each([0, 1, 2.5])('finds every box that meets an area when everything has grown by %s', (scale) => {
  const near = indexBoxes(scattered, scale)

  const missed = scattered.filter((area) => scattered.some((box) => doMeet(box, area, scale) && !near(area).includes(box)))

  expect(missed).toEqual([])
})

it('skips boxes that are far away', () => {
  const here = boxAt(0, 0)

  expect(indexBoxes([here, boxAt(5000, 0), boxAt(0, 5000)], 1)(boxAt(10, 10))).toEqual([here])
})

it('names a box once, however many cells it covers', () => {
  const wide = boxAt(-1000, -1000, 2000)

  expect(indexBoxes([wide], 1)(boxAt(-500, -500, 1000))).toEqual([wide])
})
