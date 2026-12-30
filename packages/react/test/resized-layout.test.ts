import { FeatureMapDocumentSchema } from '@featuremap/schema'
import type { Card, Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { drawCanvas, planCanvas, type CanvasContent, type CanvasLayout, type FlowDirection } from '../src/model/canvas-layout'
import { chooseCardShape, resizeImages, widthForNames, type CardShape } from '../src/model/card-shape'
import { findBundleProblems, findProblems, flowOf, randomFlow, type Cell } from './layout-problems'

const DIRECTIONS: FlowDirection[] = ['sideways', 'downward']
const AREA = { sideways: { width: 1400, height: 760 }, downward: { width: 358, height: 640 } }
const SIZES = [0.5, 2, 4]
const META = FeatureMapDocumentSchema.shape.meta.parse({
  name: 'Shop',
  lang: 'en',
  currentVersion: '1.0.0',
  frame: 'desktop',
  columns: [
    { key: 'web', label: 'Web', kind: 'web' },
    { key: 'app', label: 'App', kind: 'app' },
  ],
})
const AUTOMATIC = { columnKey: null }
const [WEB, PHONE] = ['web', 'app'].map((column): Card => ({ id: column, title: column, views: { [column]: { image: `${column}.png` } } })) as [Card, Card]
const KINDS: Array<[string, Card[], boolean]> = [
  ['web', [WEB], false],
  ['phone', [PHONE], false],
  ['mixed, checked', [WEB, PHONE], true],
]

const shapeAt = (cards: Card[], hasChecks: boolean, scale: number) => {
  const shape = chooseCardShape(cards, META, AUTOMATIC, hasChecks)
  return { shape, resized: resizeImages(shape, cards, META, AUTOMATIC, scale) }
}

const drawResized = (content: CanvasContent, resized: CardShape) =>
  drawCanvas(planCanvas({ ...content, shape: { ...content.shape, width: widthForNames(content.shape, resized, content.direction) } }), resized)

function contentOf(flows: Flow[], shape: CardShape, direction: FlowDirection): CanvasContent {
  return { flows, edgeChangesByKey: new Map(), edgeStyle: 'orthogonal', shape, direction, area: AREA[direction], sources: flows, arranged: new Map() }
}

const problemsOf = (layout: CanvasLayout) => [...findProblems(layout), ...layout.uses.flatMap(findBundleProblems)]

describe.each(DIRECTIONS)('card images of another size, %s', (direction) => {
  it.each(KINDS.flatMap(([name, cards, hasChecks]) => [0.5, 0.75, 1.5, 2, 4].map((scale) => [name, scale, cards, hasChecks] as const)))(
    'keep %s cards, lines and names apart at %d times',
    (_, scale, cards, hasChecks) => {
      const { shape, resized } = shapeAt(cards, hasChecks, scale)
      const problems = Array.from({ length: 40 }, (_unused, seed) => {
        const source = flowOf('source', [['s0', 0, 0], ['s1', 1, 0]], [['s0', 's1', 'Next']])
        const host = { ...randomFlow(seed), uses: [{ id: 'reused', flow: 'source', position: { col: 4, row: 1 } }] }
        return problemsOf(drawResized(contentOf([host, source], shape, direction), resized)).map((problem) => `${seed}: ${problem}`)
      })
      expect(problems.flat()).toEqual([])
    },
  )

  it.each(SIZES)('keep moved cards in the cells they were moved to at %d times', (scale) => {
    const { shape, resized } = shapeAt([WEB], false, scale)
    const flow = flowOf('flow', [['a', 0, 0], ['b', 1, 0], ['c', 2, 0]], [['a', 'b', 'go']])
    const arranged = new Map([['flow', new Map([['a', { col: 1, row: 1 }], ['b', { col: 0, row: 0 }], ['c', { col: 2, row: 0 }]])]])
    const plan = planCanvas({ ...contentOf([flow], shape, direction), arranged })
    const rankOf = (values: number[], value: number) => [...new Set(values)].sort((a, b) => a - b).indexOf(value)
    const cellsOf = ({ nodes }: CanvasLayout) =>
      nodes.map(({ card, x, y }) => [card.id, rankOf(nodes.map((node) => node.x), x), rankOf(nodes.map((node) => node.y), y)])

    expect(cellsOf(drawCanvas(plan, resized))).toEqual(cellsOf(drawCanvas(plan)))
    expect(problemsOf(drawCanvas(plan, resized))).toEqual([])
  })

  it.each(SIZES)('leave the space between cards as it was at %d times', (scale) => {
    const { shape, resized } = shapeAt([WEB], false, scale)
    const cells: Cell[] = [['a', 0, 0], ['b', 1, 0], ['c', 0, 1]]
    const plan = planCanvas(contentOf([flowOf('flow', cells, [['a', 'b', 'a long name on this line']])], shape, direction))
    const gapsOf = ({ nodes: [a, b, c] }: CanvasLayout) => [b!.x - a!.x, b!.y - a!.y, c!.x - a!.x, c!.y - a!.y].map((step, index) => (step === 0 ? 0 : step - (index % 2 ? a!.height : a!.width)))

    expect(gapsOf(drawCanvas(plan, resized))).toEqual(gapsOf(drawCanvas(plan)))
  })

  it.each(SIZES)('keep the small cards of a reused flow smaller than the original at %d times', (scale) => {
    const { shape, resized } = shapeAt([WEB], true, scale)
    const source = flowOf('source', [['s0', 0, 0]], [])
    const host = { ...flowOf('host', [['a', 0, 0]], []), uses: [{ id: 'reused', flow: 'source', position: { col: 1, row: 0 } }] }
    const small = drawResized(contentOf([host, source], shape, direction), resized).uses[0]!.cards[0]!

    expect(small.width).toBeLessThan(resized.width * 0.7)
    expect(small.height).toBeLessThan(resized.height * 0.7)
    expect(small.width).toBeGreaterThanOrEqual(150)
    expect(small.height).toBeGreaterThanOrEqual(104)
  })
})

describe('the size of a card', () => {
  it('is the very same at 100%', () => {
    const { shape, resized } = shapeAt([WEB], true, 1)
    expect(resized).toBe(shape)
  })

  it.each([
    ['web', WEB, { width: 302, height: 194 }],
    ['phone', PHONE, { width: 108, height: 234 }],
  ])('grows by its image alone: %s', (_, card, image) => {
    const { shape, resized } = shapeAt([card], true, 2)

    expect({ width: resized.width - shape.width, height: resized.height - shape.height }).toEqual(image)
  })

  it.each([
    ['web', [WEB], { width: 240, height: 252 - 97 }],
    ['phone', [PHONE], { width: 240, height: 252 - 117 }],
    ['mixed', [WEB, WEB, PHONE], { width: 266, height: 252 - 97 }],
  ])('shrinks no further than its title needs: %s', (_, cards, size) => {
    expect(shapeAt(cards, false, 0.5).resized).toEqual(size)
  })
})
