import type { Flow, FlowUse } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { computeCanvasLayout, type FlowDirection } from '../src/model/canvas-layout'
import { findBundleProblems, findProblems, flowOf, randomFlow, type Cell, type Link } from './layout-problems'

const DIRECTIONS: FlowDirection[] = ['sideways', 'downward']
const AREA = { sideways: { width: 1400, height: 760 }, downward: { width: 358, height: 640 } }
const NO_CHANGES = new Map()

function sourceOf(cardCount: number): Flow {
  const cells = Array.from({ length: cardCount }, (_, index): Cell => [`s${index}`, index, 0])
  const links = cells.slice(1).map(([id], index): Link => [`s${index}`, id, 'Next'])
  return flowOf('source', cells, links)
}

function hostOf(uses: FlowUse[]): Flow {
  const links = uses.flatMap(({ id }): Link[] => [
    ['cart', id, 'Not signed in'],
    [id, 'pay', 'Signed in'],
  ])
  return { ...flowOf('host', [['cart', 0, 0], ['pay', 2, 0]], [['cart', 'pay', 'Signed in already'], ...links]), uses }
}

const layoutOf = (flows: Flow[], direction: FlowDirection, sources = flows) =>
  computeCanvasLayout(flows, NO_CHANGES, 'orthogonal', undefined, direction, AREA[direction], sources)

const useAt = (id: string, col: number, row: number): FlowUse => ({ id, flow: 'source', position: { col, row } })

describe.each(DIRECTIONS)('a reused flow, %s', (direction) => {
  it.each([1, 3, 8])('keeps %i cards and their lines inside its border', (cardCount) => {
    const { uses } = layoutOf([hostOf([useAt('sign-in', 1, 1)]), sourceOf(cardCount)], direction)
    expect(uses.flatMap(findBundleProblems)).toEqual([])
    expect(uses.map(({ cards }) => cards.length)).toEqual([cardCount])
  })

  it.each([1, 3, 8])('of %i cards is not crossed by lines, names or cards', (cardCount) => {
    expect(findProblems(layoutOf([hostOf([useAt('sign-in', 1, 1)]), sourceOf(cardCount)], direction))).toEqual([])
  })

  it('can stand twice in one flow', () => {
    const layout = layoutOf([hostOf([useAt('sign-in', 1, 1), useAt('confirm', 1, 2)]), sourceOf(3)], direction)
    expect(findProblems(layout)).toEqual([])
    expect(new Set(layout.uses.map(({ key }) => key)).size).toBe(2)
  })

  it('draws lines of any reused flow inside the border', () => {
    const problems = Array.from({ length: 40 }, (_, seed) => {
      const source = { ...randomFlow(seed), id: 'source' }
      const { uses } = layoutOf([hostOf([useAt('sign-in', 1, 1)])], direction, [source])
      return uses.flatMap(findBundleProblems).map((problem) => `${seed}: ${problem}`)
    })
    expect(problems.flat()).toEqual([])
  })

  it('finds a free cell when no position is given', () => {
    const uses = [{ id: 'sign-in', flow: 'source' }, { id: 'confirm', flow: 'source' }]
    expect(findProblems(layoutOf([hostOf(uses), sourceOf(3)], direction))).toEqual([])
  })
})

describe('the size of a reused flow', () => {
  it('shows smaller cards than the original', () => {
    const { nodes, uses } = layoutOf([hostOf([useAt('sign-in', 1, 1)]), sourceOf(3)], 'sideways')
    const small = uses[0]?.cards[0]
    const original = nodes.find(({ card }) => card.id === 's0')
    expect((small?.width ?? Infinity) / (original?.width ?? 1)).toBeLessThan(0.6)
  })

  it('does not change the size of the original cards', () => {
    const sizes = new Set(layoutOf([hostOf([useAt('sign-in', 1, 1)]), sourceOf(3)], 'sideways').nodes.map(({ width, height }) => `${width}x${height}`))
    expect([...sizes]).toEqual(['320x252'])
  })
})

describe('a flow reused inside a reused flow', () => {
  const inner = { ...sourceOf(2), uses: [{ id: 'back', flow: 'host' }], edges: [{ from: 's1', to: 'back' }] }

  it('is a place with a name, not opened further', () => {
    const [bundle] = layoutOf([hostOf([useAt('sign-in', 1, 1)]), inner], 'sideways').uses
    expect(bundle?.nested.map(({ source }) => source.title)).toEqual(['host'])
    expect(bundle?.cards.map(({ card }) => card.id)).toEqual(['s0', 's1'])
  })

  it('stands clear of the cards around it', () => {
    const { uses } = layoutOf([hostOf([useAt('sign-in', 1, 1)]), inner], 'sideways')
    expect(uses.flatMap(findBundleProblems)).toEqual([])
  })
})
