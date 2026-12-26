import { describe, expect, it } from 'vitest'
import type { Rect } from '../src/model/minimap'
import { chooseFrameAspect, layoutStory, wrapText, type StoryDrawing } from '../src/model/story-layout'
import type { StoryPanel } from '../src/model/storyline'

const CHAR = 8
const measure = (text: string) => [...text].length * CHAR

function panelsOf(count: number, overrides: (index: number) => Partial<StoryPanel> = () => ({})): StoryPanel[] {
  return Array.from({ length: count }, (_, index) => ({
    number: index + 1,
    title: `Step ${index + 1}`,
    code: `P${index + 1}`,
    status: undefined,
    frames: [{ image: `${index}.png`, caption: undefined, emptyText: 'No image' }],
    next: index < count - 1 ? { label: 'next one', isConnected: true } : null,
    ...overrides(index),
  }))
}

function draw(panels: StoryPanel[], sizeOf: (index: number) => { width: number; height: number } | null): StoryDrawing {
  const sizes = panels.flatMap((_, index) => {
    const size = sizeOf(index)
    return size ? [[`${index}.png`, size] as const] : []
  })
  return layoutStory({
    heading: 'Shop',
    versionLabel: 'v1.0.0',
    panels,
    imageSizes: new Map(sizes),
    fallbackAspect: 1.6,
    measure,
  })
}

const DESKTOP = { width: 1600, height: 1000 }
const PHONE = { width: 390, height: 844 }

function isInside(inner: Rect, outer: Rect): boolean {
  const slack = 0.01
  return (
    inner.x >= outer.x - slack &&
    inner.y >= outer.y - slack &&
    inner.x + inner.width <= outer.x + outer.width + slack &&
    inner.y + inner.height <= outer.y + outer.height + slack
  )
}

function doOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

describe('layoutStory', () => {
  it.each([
    ['desktop', DESKTOP, 7, [3, 3, 1]],
    ['four desktop screens', DESKTOP, 4, [2, 2]],
    ['phone', PHONE, 9, [4, 4, 1]],
  ])('breaks a long story into rows: %s', (_, size, count, expected) => {
    const { frames } = draw(panelsOf(count), () => size)
    const rowTops = [...new Set(frames.map(({ y }) => y))]
    const rows = rowTops.map((top) => frames.filter(({ y }) => y === top).length)

    expect(rows).toEqual(expected)
  })

  it('keeps every frame the same size when images differ or are missing', () => {
    const { frames } = draw(panelsOf(5), (index) => [DESKTOP, PHONE, null, { width: 1200, height: 5000 }, DESKTOP][index] ?? null)

    expect(new Set(frames.map(({ width, height }) => `${width}x${height}`)).size).toBe(1)
    expect(frames.map(({ imageRect }) => imageRect !== null)).toEqual([true, true, false, true, true])
    expect(frames.every((frame) => !frame.imageRect || isInside(frame.imageRect, frame))).toBe(true)
  })

  it.each([
    ['desktop', DESKTOP],
    ['phone', PHONE],
  ])('keeps the picture inside its edges and lines off the frames: %s', (_, size) => {
    const drawing = draw(panelsOf(9), () => size)
    const page = { x: 0, y: 0, width: drawing.width, height: drawing.height }
    const lines = drawing.connectors.flatMap(({ points }) =>
      points.slice(1).map((point, index): Rect => {
        const from = points[index] ?? point
        return {
          x: Math.min(from.x, point.x),
          y: Math.min(from.y, point.y),
          width: Math.abs(from.x - point.x),
          height: Math.abs(from.y - point.y),
        }
      }),
    )

    expect([...drawing.frames, ...drawing.labelPlates, ...lines].every((box) => isInside(box, page))).toBe(true)
    expect(lines.some((line) => drawing.frames.some((frame) => doOverlap(line, frame)))).toBe(false)
    expect(lines.every(({ width, height }) => width === 0 || height === 0)).toBe(true)
  })

  it('writes the condition on the arrow and dashes a jump without an arrow', () => {
    const panels = panelsOf(3, (index) => (index === 1 ? { next: { label: undefined, isConnected: false } } : {}))
    const { texts, connectors } = draw(panels, () => DESKTOP)

    expect(texts.filter(({ font }) => font === 'label').map(({ text }) => text)).toEqual(['next one'])
    expect(connectors.map(({ isConnected }) => isConnected)).toEqual([true, false])
  })
})

describe('chooseFrameAspect', () => {
  it('follows most images and ignores one very tall page', () => {
    const sizes = new Map([['a', DESKTOP], ['b', DESKTOP], ['c', { width: 1200, height: 9000 }]])

    expect(chooseFrameAspect(sizes, 1)).toBe(1.6)
  })
})

describe('wrapText', () => {
  it('splits long words and ends with … when it runs out of lines', () => {
    expect(wrapText('aaaa bbbb', 5 * CHAR, 2, measure)).toEqual(['aaaa', 'bbbb'])
    expect(wrapText('날짜폴더미리보기', 5 * CHAR, 1, measure)).toEqual(['날짜폴더…'])
  })
})
