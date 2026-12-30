import type { FeatureMapDocument, Flow } from '@featuremap/schema/browser'
import { describe, expect, it } from 'vitest'
import { formatCardAgentContextMarkdown } from '../src/model/agent-context'
import { computeCanvasLayout } from '../src/model/canvas-layout'
import { applyViewerLink, parseViewerLink } from '../src/model/deep-link'
import { filterFlowsForView, filterUseSources, type FlowFilterOptions } from '../src/model/filter'
import { findLinkedPath, findStartCards } from '../src/model/linked-path'
import { storyToFlow } from '../src/model/story-flow'
import { storyEdges } from '../src/model/storyline'
import { buildVersionViewModel, cardKey } from '../src/model/versions'
import { flowOf } from './layout-problems'

const SOURCE = flowOf('source', [['terms', 0, 0], ['welcome', 1, 0]], [['terms', 'welcome']])
const HOST: Flow = {
  ...flowOf('host', [['cart', 0, 0], ['pay', 2, 0]], [['cart', 'join', 'Guest'], ['join', 'pay', 'Joined']]),
  uses: [{ id: 'join', flow: 'source', position: { col: 1, row: 0 } }],
}
const MAP: FeatureMapDocument = {
  schemaVersion: '1.0',
  meta: { name: 'Shop', lang: 'en', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }], audiences: {}, staleAfterDays: 30 },
  versions: [{ version: '1.0.0' }],
  flows: [HOST, SOURCE],
}
const PAGE = 'https://map.example.com/'

describe('the address of a card at a place', () => {
  it('comes back the same', () => {
    const state = parseViewerLink('?flow=host&card=terms&usein=host&use=join', MAP)
    expect(state).toMatchObject({ flowId: 'host', cardId: 'terms', usedAt: { flowId: 'host', useId: 'join' } })
    expect(applyViewerLink(PAGE, state, MAP)).toBe(`${PAGE}?flow=host&card=terms&usein=host&use=join`)
  })

  it.each(['card=terms&usein=host&use=gone', 'card=terms&usein=source&use=join', 'card=cart&usein=host&use=join', 'usein=host&use=join'])(
    'forgets a place that cannot hold the card: %s',
    (query) => {
      expect(parseViewerLink(`?${query}`, MAP)).not.toHaveProperty('usedAt')
    },
  )

  it('keeps a place that only the shown version has', () => {
    const { uses: _uses, ...withoutUse } = HOST
    const map: FeatureMapDocument = {
      ...MAP,
      meta: { ...MAP.meta, currentVersion: '2.0.0' },
      versions: [{ version: '1.0.0', snapshot: { flows: MAP.flows } }, { version: '2.0.0' }],
      flows: [{ ...withoutUse, edges: [] }, SOURCE],
    }

    expect(parseViewerLink('?v=1.0.0&card=terms&usein=host&use=join', map).usedAt).toEqual({ flowId: 'host', useId: 'join' })
    expect(parseViewerLink('?card=terms&usein=host&use=join', map)).not.toHaveProperty('usedAt')
  })

  it('has nothing new for a card opened in its own flow', () => {
    expect(applyViewerLink(PAGE, parseViewerLink('?card=terms', MAP), MAP)).toBe(`${PAGE}?card=terms`)
  })
})

describe('the way through a reused flow', () => {
  const layout = computeCanvasLayout(MAP.flows, new Map())

  it('is highlighted from the card before it to the card after it', () => {
    expect([...findLinkedPath(layout, cardKey('host', 'cart')).cards]).toEqual([cardKey('host', 'cart'), cardKey('host', 'join'), cardKey('host', 'pay')])
  })

  it('does not make the card after it a start', () => {
    expect([...findStartCards(layout)]).toEqual([cardKey('host', 'cart'), cardKey('source', 'terms')])
  })
})

describe('a storyline through a reused flow', () => {
  it('connects the cards on both sides of the place', () => {
    const edges = storyEdges(buildVersionViewModel(MAP, '1.0.0', null, false))
    expect(edges.map(({ from, to }) => `${from}->${to}`)).toEqual(['cart->terms', 'welcome->pay', 'terms->welcome'])
  })

  it('carries the name of the line into a saved storyline', () => {
    const story = storyToFlow({ id: 'buy', title: 'Buy', steps: ['cart', 'terms', 'welcome', 'pay'].map((card) => ({ card })) }, MAP.flows)
    expect(story?.flow.edges.map(({ label }) => label)).toEqual(['Guest', undefined, 'Joined'])
    expect(story?.sourceEdgeKeys.size).toBe(3)
  })
})

describe('the notes for an agent', () => {
  it('name the flow that a line leads into', () => {
    const [cart] = HOST.cards
    const notes = formatCardAgentContextMarkdown({ meta: MAP.meta, flow: HOST, card: cart!, targetVersion: '1.0.0', baseVersion: null })
    expect(notes).toContain('- Outgoing: reused flow `source` — "Guest"')
  })
})

describe('a changed place while only changes of one audience are shown', () => {
  const guestOnly: Flow = { ...SOURCE, cards: SOURCE.cards.map((card) => ({ ...card, conditions: { who: [card.id === 'terms' ? 'guest' : 'member'] } })) }
  const optionsFor = (selectedAudience: string): FlowFilterOptions => ({
    selectedFlowId: 'all',
    selectedAudience,
    onlyChanged: true,
    cardChangesByKey: new Map(),
    onlyCardIds: null,
    sources: [HOST, guestOnly],
    useChangesByKey: new Map([[cardKey('host', 'join'), { id: 'join', type: 'changed' } as never]]),
  })

  it('is hidden when no card of the source is for them', () => {
    expect(filterFlowsForView([HOST], optionsFor('admin'))).toEqual([])
  })

  it('shows only the cards of the source that are for them', () => {
    const [, source] = filterUseSources([HOST, guestOnly], optionsFor('guest'))
    expect(source?.cards.map(({ id }) => id)).toEqual(['terms'])
  })
})
