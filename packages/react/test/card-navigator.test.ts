import type { Card, CardChange, Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { dotGapOnScreen, frameRect, MAX_ZOOM, MIN_ZOOM } from '../src/model/canvas-camera'
import { computeCanvasLayout } from '../src/model/canvas-layout'
import {
  describeCard,
  hasVisibleCard,
  listNavigatorCards,
  nearestCardIndex,
  stepIndex,
  summarizeFlows,
  tickIndexAt,
  tickScale,
} from '../src/model/card-navigator'
import { VIEWER_TEXT } from '../src/model/viewer-text'
import { withRemovedParts } from '../src/model/filter'
import { cardKey } from '../src/model/versions'

const card = (id: string, extra: Partial<Card> = {}): Card => ({ id, title: `Title ${id}`, ...extra })
const flow = (id: string, cards: Card[]): Flow => ({ id, title: `Flow ${id}`, cards, edges: [] })
const change = (flowId: string, id: string, type: CardChange['type']) =>
  [cardKey(flowId, id), { flowId, id, type } as CardChange] as const

describe('tickIndexAt', () => {
  it.each([
    [-20, 0],
    [0, 0],
    [59, 9],
    [60, 10],
    [360, 59],
    [999, 59],
  ])('maps offset %d on a 60-card, 360px rail to card %d', (offset, index) => {
    expect(tickIndexAt(offset, 360, 60)).toBe(index)
  })

  it.each([
    [100, 0],
    [0, 5],
  ])('has no card on a %dpx rail with %d cards', (width, count) => {
    expect(tickIndexAt(10, width, count)).toBe(-1)
  })
})

describe('stepIndex', () => {
  it.each([
    ['starts at the first card going forward', -1, 1, 3, 0],
    ['starts at the last card going back', -1, -1, 3, 2],
    ['stays on the last card', 2, 1, 3, 2],
    ['stays on the first card', 0, -1, 3, 0],
    ['has nowhere to go on an empty canvas', -1, 1, 0, -1],
  ] as const)('%s', (_name, current, step, count, expected) => {
    expect(stepIndex(current, step, count)).toBe(expected)
  })
})

describe('tickScale', () => {
  it('grows under the pointer and never shrinks the current card', () => {
    expect(tickScale(0, false)).toBeCloseTo(1)
    expect(tickScale(200, false)).toBeCloseTo(tickScale(null, false))
    expect(tickScale(200, true)).toBe(tickScale(null, true))
    expect(tickScale(null, true)).toBeGreaterThan(tickScale(null, false))
  })
})

describe('frameRect', () => {
  const frame = { stage: { width: 1000, height: 800 }, insets: { top: 100, right: 0, bottom: 0, left: 200 }, maxZoom: 2 }

  it('centers the area inside the free part of the stage', () => {
    expect(frameRect({ x: 0, y: 0, width: 200, height: 100 }, frame)).toEqual({ zoom: 2, x: 400, y: 350 })
  })

  it('stays within the zoom limits for huge areas and tiny stages', () => {
    const huge = frameRect({ x: 0, y: 0, width: 1e6, height: 10 }, frame)
    const tiny = frameRect({ x: 0, y: 0, width: 0, height: 0 }, { ...frame, stage: { width: 0, height: 0 }, maxZoom: 9 })

    expect(huge.zoom).toBe(MIN_ZOOM)
    expect(tiny.zoom).toBeLessThanOrEqual(MAX_ZOOM)
  })
})

describe('dotGapOnScreen', () => {
  it.each([
    [1, 22],
    [0.6, 13.2],
    [0.5, 22],
    [0.1, 17.6],
  ])('keeps dots readable at zoom %d', (zoom, gap) => {
    expect(dotGapOnScreen(zoom)).toBeCloseTo(gap)
  })
})

describe('listNavigatorCards', () => {
  const flows = [flow('a', [card('1', { code: 'A1' }), card('2', { lifecycle: { status: 'draft' } })]), flow('b', [card('3')])]
  const layout = computeCanvasLayout(flows, new Map())

  it('follows flow order and names the diff status of every card', () => {
    const cards = listNavigatorCards(layout, new Map([change('a', '1', 'added')]), true)

    expect(cards.map((card) => describeCard(card, VIEWER_TEXT.en))).toEqual(['A1 Title 1, Added', 'Title 2, Unchanged', 'Title 3, Unchanged'])
  })

  it('shows only a notable lifecycle while diff is off', () => {
    expect(listNavigatorCards(layout, new Map(), false).map((entry) => entry.status)).toEqual([null, 'draft', null])
  })

  it('finds the card nearest to the view and tells when none is visible', () => {
    const cards = listNavigatorCards(layout, new Map(), false)
    const last = cards[2]!.node

    expect(nearestCardIndex(cards, last)).toBe(2)
    expect(nearestCardIndex([], last)).toBe(-1)
    expect(hasVisibleCard(layout, last)).toBe(true)
    expect(hasVisibleCard(layout, { x: -900, y: -900, width: 100, height: 100 })).toBe(false)
  })
})

describe('removed cards', () => {
  it('places a removed card on the canvas without covering a card at the same position', () => {
    const at = { position: { col: 0, row: 0 } }
    const flows = withRemovedParts([flow('a', [card('1', at)])], { removedCardsByFlow: new Map([['a', [card('gone', at)]]]), removedUsesByFlow: new Map() })
    const [kept, gone] = computeCanvasLayout(flows, new Map()).nodes

    expect(gone?.card.id).toBe('gone')
    expect(gone!.x).toBeGreaterThan(kept!.x)
  })
})

describe('summarizeFlows', () => {
  const meta = { columns: [{ key: 'web', label: 'Web', kind: 'web' }] } as never

  it('counts cards and changes and prefers a card with a screenshot as cover', () => {
    const flows = [flow('a', [card('1'), card('2', { views: { web: { image: 'x.webp' } } })])]
    const changes = new Map([['a', { cards: [{ type: 'added' }, { type: 'changed' }, { type: 'added' }] }]]) as never

    expect(summarizeFlows(flows, changes, meta)[0]).toMatchObject({
      detail: '2 cards · 2 added · 1 changed',
      cover: { id: '2' },
    })
  })

  it('handles a flow without cards', () => {
    expect(summarizeFlows([flow('a', [])], new Map(), meta)[0]).toMatchObject({ detail: '0 cards', cover: undefined })
  })
})
