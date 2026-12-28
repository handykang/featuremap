import type { Card, Edge, Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { computeCanvasLayout, type CanvasLayout, type PositionedEdge } from '../src/model/canvas-layout'
import { storyToFlow } from '../src/model/story-flow'

interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

type Cell = [id: string, col: number, row: number]
type Link = [from: string, to: string, label?: string]

const LABEL_HEIGHT = 21

function flowOf(id: string, cells: Cell[], links: Link[]): Flow {
  return {
    id,
    title: id,
    cards: cells.map(([cardId, col, row]): Card => ({ id: cardId, title: cardId, position: { col, row } })),
    edges: links.map(([from, to, label]): Edge => ({ from, to, ...(label ? { label } : {}) })),
  }
}

function layoutOf(...flows: Flow[]): CanvasLayout {
  return computeCanvasLayout(flows, new Map())
}

function cornersOf({ path }: PositionedEdge): Array<[number, number]> {
  const commands = [...path.matchAll(/([MLQ]) ([-\d. ]+)/g)].map(([, type, args]) => ({
    type,
    numbers: (args ?? '').trim().split(' ').map(Number),
  }))
  return commands.flatMap(({ type, numbers: [x = NaN, y = NaN] }, index): Array<[number, number]> => {
    const isCurveStart = type === 'L' && commands[index + 1]?.type === 'Q'
    return isCurveStart ? [] : [[x, y]]
  })
}

function segmentsOf(edge: PositionedEdge): Segment[] {
  const corners = cornersOf(edge)
  return corners.slice(1).map(([x2, y2], index) => {
    const [x1, y1] = corners[index] ?? [NaN, NaN]
    return { x1, y1, x2, y2 }
  })
}

function boxOf({ x1, y1, x2, y2 }: Segment): Box {
  return { left: Math.min(x1, x2), top: Math.min(y1, y2), right: Math.max(x1, x2), bottom: Math.max(y1, y2) }
}

function doOverlap(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

function labelBox(edge: PositionedEdge): Box {
  const width = [...(edge.label ?? '')].reduce((sum, char) => sum + (char >= '\u1100' ? 10 : 6.3), 18)
  return {
    left: edge.labelX - width / 2,
    right: edge.labelX + width / 2,
    top: edge.labelY - LABEL_HEIGHT / 2,
    bottom: edge.labelY + LABEL_HEIGHT / 2,
  }
}

function sharedLength(a: Segment, b: Segment): number {
  const first = boxOf(a)
  const second = boxOf(b)
  const isSameColumn = a.x1 === a.x2 && b.x1 === b.x2 && a.x1 === b.x1
  const isSameRow = a.y1 === a.y2 && b.y1 === b.y2 && a.y1 === b.y1
  if (isSameColumn) return Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top)
  if (isSameRow) return Math.min(first.right, second.right) - Math.max(first.left, second.left)
  return 0
}

function findProblems(layout: CanvasLayout): string[] {
  const nameOf = (edge: PositionedEdge) => `${edge.from}->${edge.to}(${edge.label ?? ''})`
  const cards = layout.nodes.map((node) => ({
    id: node.card.id,
    box: { left: node.x, top: node.y, right: node.x + node.width, bottom: node.y + node.height },
  }))
  const labelled = layout.edges.filter((edge) => edge.label)
  const problems: string[] = []
  layout.edges.forEach((edge, index) => {
    const segments = segmentsOf(edge)
    for (const segment of segments) {
      if (segment.x1 !== segment.x2 && segment.y1 !== segment.y2) problems.push(`${nameOf(edge)} is slanted`)
      for (const card of cards) {
        if (doOverlap(boxOf(segment), card.box)) problems.push(`${nameOf(edge)} crosses card ${card.id}`)
      }
      for (const other of labelled) {
        if (other !== edge && doOverlap(boxOf(segment), labelBox(other))) {
          problems.push(`${nameOf(edge)} crosses label of ${nameOf(other)}`)
        }
      }
    }
    for (const other of layout.edges.slice(index + 1)) {
      if (other.from === edge.from) continue
      const isMerged = segments.some((a) => segmentsOf(other).some((b) => sharedLength(a, b) > 0))
      if (isMerged) problems.push(`${nameOf(edge)} hides ${nameOf(other)}`)
    }
  })
  for (const edge of labelled) {
    const box = labelBox(edge)
    if (cards.some((card) => doOverlap(box, card.box))) problems.push(`label of ${nameOf(edge)} covers a card`)
    if (labelled.some((other) => other !== edge && doOverlap(box, labelBox(other)))) {
      problems.push(`label of ${nameOf(edge)} covers another label`)
    }
    const sitsOnLine = segmentsOf(edge).some((segment) => {
      const line = boxOf(segment)
      return (
        line.left <= edge.labelX &&
        edge.labelX <= line.right &&
        line.top <= edge.labelY &&
        edge.labelY <= line.bottom
      )
    })
    if (!sitsOnLine) problems.push(`label of ${nameOf(edge)} is off its line`)
  }
  return problems
}

const GRID: Cell[] = [
  ['a', 0, 0],
  ['b', 1, 0],
  ['c', 2, 0],
  ['d', 0, 1],
  ['e', 1, 1],
  ['f', 2, 1],
  ['g', 0, 2],
  ['h', 2, 2],
]

function seededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

function randomFlow(seed: number): Flow {
  const random = seededRandom(seed)
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)] as T
  const cells = Array.from({ length: 16 }, (_, index): Cell => [`n${index}`, index % 4, Math.floor(index / 4)]).filter(
    () => random() > 0.3,
  )
  const ids = cells.map(([id]) => id)
  const links = Array.from({ length: 14 }, (_, index): Link => [
    pick(ids),
    pick(ids),
    pick([`go ${index}`, undefined, `기획전 프로그램 선택 ${index}`]),
  ])
  return flowOf(`flow-${seed}`, cells, links)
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
