import { FeatureMapDocumentSchema } from '@featuremap/schema'
import type { Card, Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { drawCanvas, planCanvas, type CanvasContent, type CanvasLayout, type FlowDirection } from '../src/model/canvas-layout'
import { chooseCardShape, enlargeImages, type CardShape } from '../src/model/card-shape'
import { findBundleProblems, findProblems, flowOf, randomFlow, type Cell } from './layout-problems'

const DIRECTIONS: FlowDirection[] = ['sideways', 'downward']
const AREA = { sideways: { width: 1400, height: 760 }, downward: { width: 358, height: 640 } }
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
  return { shape, enlarged: enlargeImages(shape, cards, META, AUTOMATIC, scale) }
}

function contentOf(flows: Flow[], shape: CardShape, direction: FlowDirection): CanvasContent {
  return { flows, edgeChangesByKey: new Map(), edgeStyle: 'orthogonal', shape, direction, area: AREA[direction], sources: flows, arranged: new Map() }
}

const problemsOf = (layout: CanvasLayout) => [...findProblems(layout), ...layout.uses.flatMap(findBundleProblems)]

describe.each(DIRECTIONS)('larger card images, %s', (direction) => {
  it.each(KINDS.flatMap(([name, cards, hasChecks]) => [1.05, 1.5, 2].map((scale) => [name, scale, cards, hasChecks] as const)))(
    'keep %s cards, lines and names apart at %d times',
    (_, scale, cards, hasChecks) => {
      const { shape, enlarged } = shapeAt(cards, hasChecks, scale)
      const problems = Array.from({ length: 40 }, (_unused, seed) => {
        const source = flowOf('source', [['s0', 0, 0], ['s1', 1, 0]], [['s0', 's1', 'Next']])
        const host = { ...randomFlow(seed), uses: [{ id: 'reused', flow: 'source', position: { col: 4, row: 1 } }] }
        return problemsOf(drawCanvas(planCanvas(contentOf([host, source], shape, direction)), enlarged)).map((problem) => `${seed}: ${problem}`)
      })
      expect(problems.flat()).toEqual([])
    },
  )

  it('keep moved cards in the cells they were moved to', () => {
    const { shape, enlarged } = shapeAt([WEB], false, 2)
    const flow = flowOf('flow', [['a', 0, 0], ['b', 1, 0], ['c', 2, 0]], [['a', 'b', 'go']])
    const arranged = new Map([['flow', new Map([['a', { col: 1, row: 1 }], ['b', { col: 0, row: 0 }], ['c', { col: 2, row: 0 }]])]])
    const plan = planCanvas({ ...contentOf([flow], shape, direction), arranged })
    const rankOf = (values: number[], value: number) => [...new Set(values)].sort((a, b) => a - b).indexOf(value)
    const cellsOf = ({ nodes }: CanvasLayout) =>
      nodes.map(({ card, x, y }) => [card.id, rankOf(nodes.map((node) => node.x), x), rankOf(nodes.map((node) => node.y), y)])

    expect(cellsOf(drawCanvas(plan, enlarged))).toEqual(cellsOf(drawCanvas(plan)))
    expect(problemsOf(drawCanvas(plan, enlarged))).toEqual([])
  })

  it('leave the space between cards as it was', () => {
    const { shape, enlarged } = shapeAt([WEB], false, 2)
    const cells: Cell[] = [['a', 0, 0], ['b', 1, 0], ['c', 0, 1]]
    const plan = planCanvas(contentOf([flowOf('flow', cells, [['a', 'b', 'a long name on this line']])], shape, direction))
    const gapsOf = ({ nodes: [a, b, c] }: CanvasLayout) => [b!.x - a!.x, b!.y - a!.y, c!.x - a!.x, c!.y - a!.y].map((step, index) => (step === 0 ? 0 : step - (index % 2 ? a!.height : a!.width)))

    expect(gapsOf(drawCanvas(plan, enlarged))).toEqual(gapsOf(drawCanvas(plan)))
  })

  it('keep the small cards of a reused flow smaller than the original', () => {
    const { shape, enlarged } = shapeAt([WEB], true, 1.5)
    const source = flowOf('source', [['s0', 0, 0]], [])
    const host = { ...flowOf('host', [['a', 0, 0]], []), uses: [{ id: 'reused', flow: 'source', position: { col: 1, row: 0 } }] }
    const plan = planCanvas(contentOf([host, source], shape, direction))
    const smallOf = (layout: CanvasLayout) => layout.uses[0]!.cards[0]!

    expect(smallOf(drawCanvas(plan, enlarged)).width).toBeGreaterThan(smallOf(drawCanvas(plan)).width)
    expect(smallOf(drawCanvas(plan, enlarged)).width).toBeLessThan(enlarged.width)
  })
})

describe('the size of a card', () => {
  it('is the very same at 100%', () => {
    const { shape, enlarged } = shapeAt([WEB], true, 1)
    expect(enlarged).toBe(shape)
  })

  it.each([
    ['web', WEB, { width: 302, height: 194 }],
    ['phone', PHONE, { width: 108, height: 234 }],
  ])('grows by its image alone: %s', (_, card, image) => {
    const { shape, enlarged } = shapeAt([card], true, 2)

    expect({ width: enlarged.width - shape.width, height: enlarged.height - shape.height }).toEqual(image)
  })
})
