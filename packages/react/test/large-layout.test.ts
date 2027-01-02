import { describe, expect, it } from 'vitest'
import { computeCanvasLayout, type FlowDirection } from '../src/model/canvas-layout'
import { WIDE_CARD } from '../src/model/card-shape'
import { findProblems, randomFlow } from './layout-problems'

const FLOWS = Array.from({ length: 30 }, (_, seed) => randomFlow(seed))
const AREAS = [
  ['sideways', { width: 1400, height: 760 }],
  ['downward', { width: 358, height: 640 }],
] as const

const draw = (direction: FlowDirection, area: { width: number; height: number }) => computeCanvasLayout(FLOWS, new Map(), 'orthogonal', WIDE_CARD, direction, area)

const SLOW_CHECK = { timeout: 30_000 }

describe.each(AREAS)('a map of 30 flows and over 300 cards, %s', SLOW_CHECK, (direction, area) => {
  it('keeps every card, line and name apart', () => {
    const layout = draw(direction, area)

    expect(layout.nodes.length).toBeGreaterThan(300)
    expect(findProblems(layout)).toEqual([])
  })

  it('comes out the very same every time', () => {
    expect(draw(direction, area)).toEqual(draw(direction, area))
  })
})
