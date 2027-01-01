import { FeatureMapDocumentSchema } from '@featuremap/schema'
import { describe, expect, it } from 'vitest'
import { computeCanvasLayout } from '../src/model/canvas-layout'
import { flowImageFileName, listScalesToTry, pictureOfFlow, sharpestUsefulScale } from '../src/model/flow-image'
import { fitPicture } from '../src/lib/dom-image/boxes'
import { cutToFit, joinLines, type Letter } from '../src/lib/dom-image/text'

const { flows } = FeatureMapDocumentSchema.parse({
  schemaVersion: '1.0',
  meta: { name: 'Shop', lang: 'en', currentVersion: '1.0.0', frame: 'desktop', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
  versions: [],
  flows: [
    { id: 'join', title: 'Join', cards: [{ id: 'terms', title: 'Terms' }], edges: [] },
    {
      id: 'buy',
      title: 'Buy',
      cards: [{ id: 'cart', title: 'Cart' }, { id: 'paid', title: 'Paid' }],
      uses: [{ id: 'sign-up', flow: 'join' }],
      edges: [{ from: 'cart', to: 'paid', label: 'Pay' }, { from: 'sign-up', to: 'paid' }],
    },
  ],
})
const layout = computeCanvasLayout(flows, new Map())

describe('the part of the canvas that becomes an image', () => {
  it('has every card, reused flow and line of the flow, and nothing of the others', () => {
    const picture = pictureOfFlow(layout, 'buy')!

    expect(picture.layout.nodes.map(({ card }) => card.id)).toEqual(['cart', 'paid'])
    expect(picture.layout.uses.map(({ use }) => use.id)).toEqual(['sign-up'])
    expect(picture.layout.edges).toHaveLength(2)
    expect(picture.layout.lanes.map(({ flowId }) => flowId)).toEqual(['buy'])
  })

  it('leaves the same room on every side of the box', () => {
    const { area, layout: { lanes: [lane] } } = pictureOfFlow(layout, 'buy')!

    expect([lane!.x - area.x, lane!.y - area.y, area.x + area.width - lane!.x - lane!.width, area.y + area.height - lane!.y - lane!.height]).toEqual([32, 32, 32, 32])
  })

  it('is nothing for a flow that is not on the canvas', () => {
    expect(pictureOfFlow(layout, 'gone')).toBeNull()
  })
})

describe('the size of the image', () => {
  it.each([
    ['as large as the original screens need', 1208, 302, 4],
    ['never larger than four times', 6000, 302, 4],
    ['in between', 906, 302, 3],
    ['at least twice, so that the texts stay sharp', 100, 302, 2],
  ])('is %s', (_name, original, drawn, scale) => {
    expect(sharpestUsefulScale([{ original: { width: original, height: 1 }, drawn: { width: drawn, height: 1 } }])).toBe(scale)
  })

  it('is twice without screens', () => {
    expect(sharpestUsefulScale([])).toBe(2)
  })

  it('starts sharp and goes down to the size on the canvas', () => {
    const scales = listScalesToTry({ width: 1000, height: 500 }, 4)

    expect([scales[0], scales.at(-1)]).toEqual([4, 1])
    expect(scales).toEqual([...scales].sort((a, b) => b - a))
  })

  it.each([
    ['many pixels', 10_000, 4000],
    ['a long side', 20_000, 300],
  ])('starts lower for %s', (_name, width, height) => {
    const [first = 0] = listScalesToTry({ width, height }, 4)

    expect(first).toBeGreaterThanOrEqual(1)
    expect(first).toBeLessThan(4)
    expect(width * first).toBeLessThanOrEqual(32_000)
    expect(width * height * first ** 2).toBeLessThanOrEqual(64_000_001)
  })

  it('still tries the size on the canvas when a sharper one has too many pixels', () => {
    expect(listScalesToTry({ width: 12_000, height: 10_000 }, 4)).toEqual([1])
  })

  it.each([[40_000, 300], [20_000, 20_000]])('has no scale for %i by %i', (width, height) => {
    expect(listScalesToTry({ width, height }, 4)).toEqual([])
  })
})

describe('the name of the file', () => {
  it.each([
    ['모리 상점', '주문하기', '모리-상점-주문하기.png'],
    ['Shop', 'Pay / ship: "fast"? <1|2> *\\', 'Shop-Pay-ship-fast-1-2.png'],
    ['Shop', '../../etc', 'Shop-etc.png'],
    ['Shop', '🎉🎉', 'Shop-flow-1.png'],
    ['???', 'ギフトを贈る', 'ギフトを贈る.png'],
  ])('of %s and %s is %s', (map, flow, name) => {
    expect(flowImageFileName(map, flow, 'flow-1')).toBe(name)
  })

  it('composes letters that arrive in parts', () => {
    expect(flowImageFileName('Shop', '결제'.normalize('NFD'), 'pay')).toBe('Shop-결제.png')
  })

  it('fits in a folder even when the titles are very long', () => {
    expect(new TextEncoder().encode(flowImageFileName('가'.repeat(300), '나'.repeat(300), 'x')).length).toBeLessThanOrEqual(255)
  })
})

describe('text that does not fit its box', () => {
  const lettersOf = (text: string, perLine: number): Letter[] =>
    [...text].map((letter, index) => ({ text: letter, x: (index % perLine) * 10, y: Math.floor(index / perLine) * 20, width: 10, height: 20 }))
  const shownIn = (letters: Letter[], width: number, height: number) => {
    const { letters: shown, ellipsis } = cutToFit(letters, { x: 0, y: 0, width, height }, 10)
    return { text: shown.map(({ text }) => text).join(''), ellipsisAt: ellipsis?.x }
  }

  it('stays whole when it fits', () => {
    expect(shownIn(lettersOf('abcdef', 3), 30, 40)).toEqual({ text: 'abcdef', ellipsisAt: undefined })
  })

  it('ends with an ellipsis inside the box on one line', () => {
    expect(shownIn(lettersOf('abcdef', 6), 40, 20)).toEqual({ text: 'abc', ellipsisAt: 30 })
  })

  it('ends with an ellipsis on the last line that is shown', () => {
    expect(shownIn(lettersOf('abcdefghi', 3), 30, 40)).toEqual({ text: 'abcde', ellipsisAt: 20 })
  })

  it('has no space before the ellipsis', () => {
    expect(shownIn(lettersOf('ab cdef', 7), 40, 20)).toEqual({ text: 'ab', ellipsisAt: 20 })
  })

  it('is written line by line', () => {
    expect(joinLines(lettersOf('abcde', 2), () => true).map((line) => line.map(({ text }) => text).join(''))).toEqual(['ab', 'cd', 'e'])
  })
})

describe('a screen in its card', () => {
  const box = { x: 10, y: 20, width: 100, height: 50 }

  it('is shown whole, in the middle', () => {
    expect(fitPicture(box, { width: 50, height: 50 }, 'contain', [0.5, 0.5])).toEqual({ x: 35, y: 20, width: 50, height: 50 })
  })

  it('fills the card from the top when it is a long page', () => {
    expect(fitPicture(box, { width: 50, height: 500 }, 'cover', [0.5, 0])).toEqual({ x: 10, y: 20, width: 100, height: 1000 })
  })
})
