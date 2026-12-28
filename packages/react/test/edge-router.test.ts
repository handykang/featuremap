import type { Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { computeCanvasLayout, type CanvasLayout } from '../src/model/canvas-layout'
import { storyToFlow } from '../src/model/story-flow'
import { cornersOf, findProblems, flowOf, GRID, randomFlow, type Cell, type Link } from './layout-problems'

function layoutOf(...flows: Flow[]): CanvasLayout {
  return computeCanvasLayout(flows, new Map())
}

function layoutOfStory(stepCount: number, labelOf: (step: number) => string | undefined): CanvasLayout {
  const ids = Array.from({ length: stepCount }, (_, index) => `s${index + 1}`)
  const map = flowOf(
    'map',
    ids.map((id, col): Cell => [id, col, 0]),
    ids.slice(1).map((id, index): Link => [ids[index] ?? '', id, labelOf(index + 1)]),
  )
  const saved = storyToFlow({ id: 'story', title: 'story', steps: ids.map((card) => ({ card })) }, [map])
  if (!saved) throw new Error('The story lost a card')
  return layoutOf(saved.flow)
}

const STORY_LABELS: Array<[string, (step: number) => string | undefined]> = [
  ['no labels', () => undefined],
  ['short labels', (step) => `go ${step}`],
  ['long labels', (step) => `기획전 프로그램 선택 ${step}`],
  ['some labels', (step) => (step % 4 === 0 ? undefined : `go ${step}`)],
]

describe('saved story lines', () => {
  it.each(STORY_LABELS)('enters the first card of every next row from the left: %s', (_, labelOf) => {
    const { edges, nodes } = layoutOfStory(13, labelOf)
    const entries = [3, 7, 11].map((index) => cornersOf(edges[index]!).slice(-2))
    const firstCards = [4, 8, 12].map((index) => nodes[index]!)

    expect(entries.map(([, end]) => end)).toEqual(firstCards.map(({ x, y, height }) => [x, y + height / 2]))
    expect(entries.every(([before, end]) => before![0] < end![0] && before![1] === end![1])).toBe(true)
  })

  it.each(STORY_LABELS)('keeps lines, cards and labels apart in stories of any length: %s', (_, labelOf) => {
    const problems = Array.from({ length: 16 }, (_, index) => index + 2).flatMap((stepCount) =>
      findProblems(layoutOfStory(stepCount, labelOf)).map((problem) => `${stepCount} steps: ${problem}`),
    )

    expect(problems).toEqual([])
  })
})

describe('orthogonal edges', () => {
  it.each<[string, Link[]]>([
    ['forward and branching', [['a', 'b', 'x'], ['a', 'e', 'y'], ['a', 'h', 'z']]],
    ['backward', [['c', 'a', 'home'], ['f', 'a', 'home'], ['a', 'c', 'skip']]],
    ['back along the same row', [['a', 'b', 'open'], ['b', 'a', 'close']]],
    ['same column', [['a', 'd', 'down'], ['d', 'a', 'up'], ['a', 'g', 'far']]],
    ['self', [['e', 'e', 'retry'], ['e', 'f', 'next']]],
    ['two edges between the same cards', [['a', 'b', 'one'], ['a', 'b', 'two'], ['a', 'd', 'three'], ['a', 'd', 'four']]],
    ['swapped rows', [['a', 'e', 'x'], ['d', 'b', 'y']]],
    ['one busy target', [['a', 'f', '1'], ['b', 'f', '2'], ['c', 'f', '3'], ['d', 'f', '4'], ['e', 'f', '5'], ['g', 'f', '6'], ['h', 'f', '7']]],
    ['a label longer than the gap', [['a', 'b', 'Use a social account that is already linked'], ['a', 'd', 'Use a social account that is already linked']]],
  ])('keeps lines, cards and labels apart: %s', (_, links) => {
    const layout = layoutOf(flowOf('flow', GRID, links))

    expect(layout.edges).toHaveLength(links.length)
    expect(findProblems(layout)).toEqual([])
  })

  it('keeps lines, cards and labels apart in random maps', () => {
    const problems = Array.from({ length: 300 }, (_, seed) => seed + 1).flatMap((seed) =>
      findProblems(layoutOf(randomFlow(seed))).map((problem) => `${seed}: ${problem}`),
    )

    expect(problems).toEqual([])
  })

  it('still enters an earlier column from the right in a normal flow', () => {
    const layout = layoutOf(flowOf('flow', GRID, [['c', 'd', 'next']]))
    const target = layout.nodes.find(({ card }) => card.id === 'd')!

    expect(cornersOf(layout.edges[0]!).at(-1)?.[0]).toBe(target.x + target.width)
  })

  it('leaves a card as one stem and splits later', () => {
    const layout = layoutOf(flowOf('flow', GRID, [['a', 'b'], ['a', 'e'], ['a', 'h'], ['a', 'a']]))
    const stems = layout.edges.map((edge) => cornersOf(edge)[0])

    expect(new Set(stems.map(String)).size).toBe(1)
  })

  it('connects cards of different flows, side by side and on another line of flows', () => {
    const wide: Cell[] = Array.from({ length: 5 }, (_, col): Cell => [`w${col}`, col, 0])
    const layout = layoutOf(
      flowOf('one', [['a', 0, 0], ['b', 0, 1]], [['a', 'c', 'next door'], ['b', 'w2', 'below']]),
      flowOf('two', [['c', 0, 0], ['d', 0, 1]], [['d', 'a', 'back']]),
      flowOf('three', wide, [['w0', 'a', 'up']]),
    )

    expect(layout.edges).toHaveLength(4)
    expect(findProblems(layout)).toEqual([])
  })

  it('keeps labels apart when many cards share the target of a straight line', () => {
    const rows = Array.from({ length: 9 }, (_, row) => row)
    const layout = layoutOf(
      flowOf(
        'flow',
        [...rows.map((row): Cell => [`s${row}`, 0, row]), ['target', 1, 0]],
        rows.map((row): Link => [`s${row}`, 'target', `open ${row}`]),
      ),
    )

    expect(findProblems(layout)).toEqual([])
  })

  it('keeps every line inside the board when many cards link to another line of flows', () => {
    const wide = (id: string): Cell[] => Array.from({ length: 6 }, (_, col): Cell => [`${id}${col}`, col, 0])
    const layout = layoutOf(
      flowOf('one', wide('a'), wide('a').map(([id], index): Link => [id, `b${index}`])),
      flowOf('two', wide('b'), []),
    )
    const leftmost = Math.min(...layout.edges.flatMap(cornersOf).map(([x]) => x))

    expect(leftmost).toBeGreaterThanOrEqual(0)
    expect(findProblems(layout)).toEqual([])
  })

  it('keeps the curved lines available', () => {
    const layout = computeCanvasLayout([flowOf('flow', GRID, [['a', 'e', 'x']])], new Map(), 'curved')

    expect(layout.edges[0]?.path).toContain(' C ')
  })
})
