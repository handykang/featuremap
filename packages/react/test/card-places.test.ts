import type { Flow, FlowUse } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import type { GridPoint } from '../src/model/board-plan'
import { computeCanvasLayout, type FlowDirection } from '../src/model/canvas-layout'
import { arrangeFlow, formatMoves, limitStep, parseMoves, planMove, reachableSteps, withMovedCards, type FlowPlaces } from '../src/model/card-places'
import { nearestCell, rectOfCell } from '../src/model/lane-cells'
import { findProblems, flowOf, randomFlow, type Cell } from './layout-problems'

const anyUse = () => true
const at = (col: number, row: number): GridPoint => ({ col, row })
const cellsOf = (places: Pick<FlowPlaces, 'current'>) => Object.fromEntries([...places.current].map(([id, { col, row }]) => [id, [col, row]]))
const LINE: Cell[] = [['a', 0, 0], ['b', 1, 0], ['c', 2, 0]]
const line = flowOf('f', LINE, [['a', 'b'], ['b', 'c']])
const moveIn = (flow: Flow, ids: string[], step: GridPoint, moves = parseMoves(null)) => {
  const places = arrangeFlow(flow, moves.get(flow.id) ?? new Map(), anyUse)
  return withMovedCards(moves, places, planMove(places.current, ids, step))
}

describe('moving cards on the grid', () => {
  it('puts a card in an empty cell and leaves the others alone', () => {
    const moves = moveIn(line, ['c'], at(-1, 1))

    const places = arrangeFlow(line, moves.get('f')!, anyUse)
    expect(cellsOf(places)).toEqual({ a: [0, 0], b: [1, 0], c: [1, 1] })
    expect([...places.movedIds]).toEqual(['c'])
  })

  it('swaps with the card in the cell', () => {
    const places = arrangeFlow(line, moveIn(line, ['a'], at(2, 0)).get('f')!, anyUse)

    expect(cellsOf(places)).toEqual({ a: [2, 0], b: [1, 0], c: [0, 0] })
    expect(places.movedIds.size).toBe(2)
  })

  it('forgets a card that is put back', () => {
    const moved = moveIn(line, ['c'], at(0, 1))

    expect(moveIn(line, ['c'], at(0, -1), moved).size).toBe(0)
  })

  it('moves a group by the same step and sends the cards in its way to the cells it left', () => {
    const flow = flowOf('f', [['a', 0, 0], ['b', 1, 0], ['c', 2, 0], ['d', 3, 0]], [])
    const places = arrangeFlow(flow, moveIn(flow, ['a', 'b'], at(1, 0)).get('f')!, anyUse)

    expect(cellsOf(places)).toEqual({ a: [1, 0], b: [2, 0], c: [0, 0], d: [3, 0] })
  })

  it('reaches one new row or column past every side', () => {
    const { current } = arrangeFlow(line, new Map(), anyUse)
    const reach = reachableSteps(current, ['b', 'c'])

    expect(limitStep(at(-9, -9), reach)).toEqual(at(-2, -1))
    expect(limitStep(at(9, 9), reach)).toEqual(at(1, 1))
  })

  it.each(Array.from({ length: 60 }, (_, seed) => seed + 1))('never loses or stacks a card, in shape and lines, for random moves %i', (seed) => {
    const flow = randomFlow(seed)
    const ids = flow.cards.map(({ id }) => id)
    let moves = parseMoves(null)
    for (let turn = 0; turn < 5; turn += 1) {
      const chosen = ids.filter((_, index) => (index * 7 + seed + turn) % 4 === 0)
      const picked = chosen.length > 0 ? chosen : ids.slice(0, 1)
      const { current } = arrangeFlow(flow, moves.get(flow.id) ?? new Map(), anyUse)
      const step = limitStep(at(((seed * (turn + 3)) % 7) - 3, ((seed * (turn + 5)) % 5) - 2), reachableSteps(current, picked))
      moves = moveIn(flow, picked, step, moves)
      const { current: next } = arrangeFlow(flow, moves.get(flow.id) ?? new Map(), anyUse)
      expect(new Set([...next.values()].map(({ col, row }) => `${col}:${row}`)).size).toBe(ids.length)
      for (const id of picked) expect(next.get(id)).toEqual(at(current.get(id)!.col + step.col, current.get(id)!.row + step.row))
    }
    const { current } = arrangeFlow(flow, moves.get(flow.id) ?? new Map(), anyUse)
    for (const direction of ['sideways', 'downward'] as FlowDirection[]) {
      const layout = computeCanvasLayout([flow], new Map(), 'orthogonal', undefined, direction, { width: 1000, height: 700 }, [flow], new Map([[flow.id, current]]))
      expect(findProblems(layout)).toEqual([])
    }
  })
})

describe('a map that changed after cards were moved', () => {
  const moves = new Map([['b', at(2, 1)], ['gone', at(0, 0)]])

  it('ignores a card that is gone', () => {
    expect(cellsOf(arrangeFlow(line, moves, anyUse))).toEqual({ a: [0, 0], b: [2, 1], c: [2, 0] })
  })

  it('moves to the nearest free cell when a new card sits in the same cell', () => {
    const grown = flowOf('f', [...LINE, ['new', 2, 1]], [])

    expect(cellsOf(arrangeFlow(grown, moves, anyUse))).toEqual({ a: [0, 0], b: [2, 2], c: [2, 0], new: [2, 1] })
  })

  it('keeps a card removed in a comparison out of the way of the moved one', () => {
    const compared = flowOf('f', [...LINE, ['old', 2, 1]], [])
    const places = arrangeFlow(compared, moves, anyUse, new Set(['old']))

    expect(cellsOf(places)).toEqual({ a: [0, 0], b: [2, 1], c: [2, 0], old: [2, 2] })
    expect([...places.movedIds]).toEqual(['b'])
  })

  it('saves what is on screen after the next move, so two cards never want one cell', () => {
    const grown = flowOf('f', [...LINE, ['new', 2, 1]], [])
    const next = moveIn(grown, ['new'], at(-1, 0), new Map([['f', moves]]))

    expect(next.get('f')!.get('b')).toEqual(at(2, 2))
    expect(next.get('f')!.get('gone')).toEqual(at(0, 0))
  })
})

describe('what the browser keeps', () => {
  it('reads back what it wrote', () => {
    const moves = new Map([['f', new Map([['a', at(-1, 3)]])]])

    expect(parseMoves(formatMoves(moves))).toEqual(moves)
  })

  it.each([null, '', '{', '[]', 'null', '{"flows":[1]}', '{"flows":{"f":[1]}}', '{"flows":{"f":{"a":["1",2],"b":[1e9,0],"c":[1.5,0],"d":null}}}'])('falls back to the original places for %s', (text) => {
    expect(parseMoves(text).size).toBe(0)
  })
})

describe('cells on the screen', () => {
  const directions: FlowDirection[] = ['sideways', 'downward']
  const use: FlowUse = { id: 'join', flow: 'source', position: at(1, 1) }
  const source = flowOf('source', [['s1', 0, 0], ['s2', 1, 0]], [['s1', 's2']])
  const host: Flow = { ...flowOf('f', LINE, [['a', 'b'], ['b', 'join']]), uses: [use] }

  it.each(directions)('match the cards drawn in them, and find the cell under a card, %s', (direction) => {
    const { current } = arrangeFlow(host, new Map([['a', at(-1, 0)]]), anyUse)
    const layout = computeCanvasLayout([source, host], new Map(), 'orthogonal', undefined, direction, undefined, [source, host], new Map([['f', current]]))
    const cells = layout.cells.find(({ flowId }) => flowId === 'f')!
    const range = { first: at(-2, -1), last: at(3, 2) }
    const drawn = [
      ...layout.nodes.filter(({ flowId }) => flowId === 'f').map((node) => ({ ...node, id: node.card.id })),
      ...layout.uses.map((place) => ({ ...place, id: place.use.id })),
    ]

    expect(drawn).toHaveLength(4)
    for (const { id, x, y, width, height } of drawn) {
      expect(rectOfCell(cells, current.get(id)!, { width, height })).toEqual({ x, y, width, height })
      expect(nearestCell(cells, { x: x + 9, y: y - 9, width, height }, range)).toEqual(current.get(id))
    }
  })

  it('takes only the size of the card it is given', () => {
    const [cells] = computeCanvasLayout([line], new Map()).cells
    const card = { x: 999, y: 999, width: 40, height: 30 }

    expect(rectOfCell(cells!, at(1, 0), card)).toEqual(rectOfCell(cells!, at(1, 0), { width: 40, height: 30 }))
  })

  it.each(directions)('draws a moved flow in even rows and leaves an untouched one as it was, %s', (direction) => {
    const flow = flowOf('f', [['a', 0, 1], ['b', 1, 0], ['c', 1, 2]], [['a', 'b'], ['a', 'c']])
    const draw = (arranged?: Map<string, FlowPlaces['current']>) => computeCanvasLayout([flow], new Map(), 'orthogonal', undefined, direction, undefined, [flow], arranged)
    const { original } = arrangeFlow(flow, new Map(), anyUse)

    expect(draw().cells[0]!.isStaggered).toBe(true)
    expect(draw(new Map([['f', original]])).cells[0]!.isStaggered).toBe(false)
    expect(draw(new Map())).toEqual(draw())
  })
})
