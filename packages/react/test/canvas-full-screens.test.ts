import type { Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { computeCanvasLayout, type CanvasLayout, type FlowDirection } from '../src/model/canvas-layout'
import { chooseCardShape, WIDE_CARD } from '../src/model/card-shape'
import { breakLabel } from '../src/model/label-text'
import { findLinkedPath, findStartCards } from '../src/model/linked-path'
import { cardKey } from '../src/model/versions'
import { cornersOf, findProblems, flowOf, GRID, randomFlow, type Cell, type Link } from './layout-problems'
import { makeReplayDocument } from './replay-fixture'

const WITH_CHECKS = { width: 320, height: 280 }
const PHONE = { width: 280, height: 252 }
const LONG_LABELS = ['소셜 계정으로 로그인하고 다음 화면으로 넘어가기', 'Use a social account that is already linked']
const DIRECTIONS: FlowDirection[] = ['sideways', 'downward']

const layoutOf = (flows: Flow[], direction: FlowDirection = 'sideways', shape = WIDE_CARD) =>
  computeCanvasLayout(flows, new Map(), 'orthogonal', shape, direction)
const cardIn = (layout: CanvasLayout, id: string) => layout.nodes.find(({ card }) => card.id === id)!

function neighbourFlow(seed: number): Flow {
  const { cards, edges } = randomFlow(seed)
  const colOf = new Map(cards.map(({ id, position }) => [id, position?.col ?? 0]))
  const isNeighbour = ({ from, to }: Flow['edges'][number]) => {
    const step = (colOf.get(to) ?? 0) - (colOf.get(from) ?? 0)
    return step === 0 || step === 1
  }
  return { id: 'near', title: 'near', cards, edges: edges.filter(isNeighbour) }
}

function overlappingCards({ nodes }: CanvasLayout): string[] {
  return nodes.flatMap((a, index) =>
    nodes
      .slice(index + 1)
      .filter((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height)
      .map((b) => `${a.card.id} covers ${b.card.id}`),
  )
}

describe.each(DIRECTIONS)('the layout of full screens, %s', (direction) => {
  it.each([
    ['wide cards', WIDE_CARD],
    ['phone cards', PHONE],
    ['cards with checks', WITH_CHECKS],
  ])('keeps right angles and nothing on top of each other in random maps: %s', (_, shape) => {
    const problems = Array.from({ length: 120 }, (_, seed) => seed + 1).flatMap((seed) =>
      [randomFlow(seed), neighbourFlow(seed)].flatMap((flow) => {
        const layout = layoutOf([flow], direction, shape)
        return [...findProblems(layout), ...overlappingCards(layout)].map((problem) => `${seed} ${flow.id}: ${problem}`)
      }),
    )

    expect(problems).toEqual([])
  })

  it('gives long labels enough lines to stay clear of the other lines', () => {
    const problems = Array.from({ length: 60 }, (_, seed) => seed + 1000).flatMap((seed) => {
      const flow = randomFlow(seed)
      const edges = flow.edges.slice(0, 9).map((edge, index) => ({ ...edge, label: `${LONG_LABELS[index % 2]} ${index}` }))
      return [WIDE_CARD, PHONE].flatMap((shape) =>
        findProblems(layoutOf([{ ...flow, edges }], direction, shape)).map((problem) => `${seed}: ${problem}`),
      )
    })

    expect(problems).toEqual([])
  })

  it('keeps apart several flows, lines between them, lines back and lines to the same card', () => {
    const layout = layoutOf(
      [
        flowOf('one', GRID, [['a', 'b', 'open'], ['b', 'a', 'back'], ['e', 'e', 'retry'], ['h', 'x', 'to the other flow']]),
        flowOf('two', [['x', 0, 0], ['y', 1, 1]], [['x', 'y', 'next'], ['y', 'a', 'home']]),
      ],
      direction,
    )

    expect(layout.edges).toHaveLength(6)
    expect([...findProblems(layout), ...overlappingCards(layout)]).toEqual([])
  })
})

describe('the saved position of a card', () => {
  it.each<[FlowDirection, 'x' | 'y', 'x' | 'y']>([
    ['sideways', 'x', 'y'],
    ['downward', 'y', 'x'],
  ])('orders the cards: %s', (direction, along, across) => {
    const layout = layoutOf([flowOf('flow', GRID, [['a', 'c', 'skip']])], direction)

    for (const [id, col, row] of GRID) {
      for (const [otherId, otherCol, otherRow] of GRID) {
        const [card, other] = [cardIn(layout, id), cardIn(layout, otherId)]
        expect(Math.sign(card[along] - other[along])).toBe(Math.sign(col - otherCol))
        expect(Math.sign(card[across] - other[across])).toBe(Math.sign(row - otherRow))
      }
    }
  })

  it('stays as it is in the map', () => {
    const flow = flowOf('flow', GRID, [['a', 'b', 'go']])
    const before = structuredClone(flow)
    layoutOf([flow], 'downward')

    expect(flow).toEqual(before)
  })

  it('lets rows without a common column share room, but never when a line skips a column', () => {
    const cells: Cell[] = [['a', 0, 0], ['b', 1, 1], ['c', 2, 0]]
    const heightWith = (links: Link[]) => layoutOf([flowOf('flow', cells, links)]).height

    expect(heightWith([['a', 'b']])).toBeLessThan(heightWith([['a', 'c']]))
  })
})

describe('the label of a line', () => {
  it('breaks into short lines without losing a word', () => {
    expect(breakLabel('', 2)).toEqual([])
    expect(breakLabel('Save', 2)).toEqual(['Save'])
    expect(breakLabel('Use a social account that is already linked', 2)).toHaveLength(2)
    expect(breakLabel('기획전 프로그램 선택하고 다음', 3).join(' ')).toBe('기획전 프로그램 선택하고 다음')
  })
})

describe('the shape of the cards', () => {
  const { meta } = makeReplayDocument()
  const phoneMeta = { ...meta, columns: [{ key: 'app', label: 'App', kind: 'app' as const }] }
  const wide = [{ id: 'a', title: 'a', views: { web: { image: 'a.png' } } }]
  const phone = [{ id: 'a', title: 'a', views: { app: { image: 'a.png' } } }]

  it('is narrower for a map of phone screens and gets one more row for checks', () => {
    const plain = chooseCardShape(wide, meta, {}, false)

    expect(chooseCardShape(phone, phoneMeta, {}, false).width).toBeLessThan(plain.width)
    expect(chooseCardShape(wide, meta, {}, true).height).toBeGreaterThan(plain.height)
  })
})

describe('the path through a card', () => {
  const layout = layoutOf([
    flowOf('flow', GRID, [['a', 'b'], ['b', 'c'], ['c', 'f'], ['a', 'e'], ['e', 'h'], ['c', 'a'], ['e', 'e']]),
  ])
  const pathOf = (id: string) => [...findLinkedPath(layout, cardKey('flow', id)).cards].map((key) => key.split('\u0000')[1]).sort()

  it('holds the cards before and after it, not the other branch', () => {
    expect(pathOf('b')).toEqual(['a', 'b', 'c', 'f'])
    expect(pathOf('h')).toEqual(['a', 'e', 'h'])
  })

  it('goes on after a line that goes up', () => {
    const upward = layoutOf([flowOf('flow', [['first', 0, 1], ['up', 0, 0], ['next', 1, 0]], [['first', 'up'], ['up', 'next']])])

    expect(findLinkedPath(upward, cardKey('flow', 'first')).cards.size).toBe(3)
  })

  it('is only the card when nothing is connected', () => {
    expect(pathOf('g')).toEqual(['g'])
  })
})

describe('the first card of a flow', () => {
  const startsOf = (...flows: Flow[]) => [...findStartCards(layoutOf(flows))].map((key) => key.split('\u0000')[1])

  it('has a line out and none in', () => {
    expect(startsOf(flowOf('flow', GRID, [['a', 'b'], ['b', 'c'], ['d', 'b']]))).toEqual(['a', 'd'])
  })

  it('is the first card when every card has a line in', () => {
    expect(startsOf(flowOf('flow', GRID, [['a', 'b'], ['b', 'a']]))).toEqual(['a'])
  })

  it('is still the first one when it also has a line to itself', () => {
    expect(startsOf(flowOf('flow', GRID, [['d', 'd', 'retry'], ['d', 'b'], ['a', 'b']]))).toEqual(['a', 'd'])
  })

  it('is still the first one when a later card leads back to it', () => {
    expect(startsOf(flowOf('flow', GRID, [['a', 'b'], ['b', 'c'], ['c', 'a', 'home'], ['d', 'b']]))).toEqual(['a', 'd'])
  })

  it('is not a card that a line reaches by going up', () => {
    const cells: Cell[] = [['up', 0, 0], ['next', 1, 0], ['first', 0, 1]]

    for (const direction of DIRECTIONS) {
      const layout = layoutOf([flowOf('flow', cells, [['first', 'up'], ['up', 'next']])], direction)
      expect([...findStartCards(layout)]).toEqual([cardKey('flow', 'first')])
    }
  })

  it.each<[string, Cell[]]>([
    ['above', [['first', 0, 1], ['list', 1, 1], ['popup', 1, 0]]],
    ['up and to the left of', [['first', 0, 1], ['list', 2, 1], ['popup', 1, 0]]],
  ])('is not a popup placed %s the card that opens it, even when it leads back', (_, cells) => {
    const links: Link[] = [['first', 'list'], ['list', 'popup', 'open'], ['popup', 'list', 'cancel']]

    for (const direction of DIRECTIONS) {
      expect([...findStartCards(layoutOf([flowOf('flow', cells, links)], direction))]).toEqual([cardKey('flow', 'first')])
    }
  })

  it('is found in every group of cards, also in one that only goes round', () => {
    const cells: Cell[] = [['a', 0, 0], ['b', 1, 0], ['c', 0, 1], ['d', 0, 2]]

    expect(startsOf(flowOf('flow', cells, [['a', 'b'], ['c', 'd'], ['d', 'c']]))).toEqual(['a', 'c'])
  })

  it('is the one the map names, however the lines go', () => {
    const flow = flowOf('flow', GRID, [['a', 'b'], ['b', 'c']])

    expect(startsOf({ ...flow, starts: ['b', 'g'] })).toEqual(['b', 'g'])
    expect(startsOf({ ...flow, cards: flow.cards.filter(({ id }) => id !== 'b'), starts: ['b'] })).toEqual([])
  })

  it('is not marked without lines, and is marked once per flow', () => {
    expect(startsOf(flowOf('flow', GRID, []))).toEqual([])
    expect(startsOf(flowOf('one', [['a', 0, 0], ['b', 1, 0]], [['a', 'b']]), flowOf('two', [['c', 0, 0], ['d', 1, 0]], [['c', 'd']]))).toEqual(['a', 'c'])
  })
})

it('leaves every line with only right angles after it is turned for a phone', () => {
  const layout = layoutOf([flowOf('flow', GRID, [['a', 'h', 'far'], ['h', 'a', 'home']])], 'downward')

  for (const edge of layout.edges) {
    const corners = cornersOf(edge)
    expect(corners.length).toBeGreaterThan(1)
    for (const [index, [x, y]] of corners.slice(1).entries()) {
      const [fromX, fromY] = corners[index]!
      expect(x === fromX || y === fromY).toBe(true)
    }
  }
})
