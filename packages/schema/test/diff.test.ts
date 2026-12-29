import { describe, expect, it } from 'vitest'
import { diffFeatureMaps, isEmptyDiff, resolveVersionFlows, VersionResolutionError } from '../src/index.js'
import { makeCard, makeDocument, makeFlow } from './factories.js'

function twoCardFlow(overrides: Parameters<typeof makeCard>[0] = {}) {
  return makeFlow({ cards: [makeCard(overrides), makeCard({ id: 'card-b', title: 'Card B' })] })
}

describe('diffFeatureMaps', () => {
  it('is empty for identical documents', () => {
    const doc = makeDocument()
    const diff = diffFeatureMaps(doc, structuredClone(doc))
    expect(isEmptyDiff(diff)).toBe(true)
    expect(diff.summary.cards).toEqual({ added: 0, removed: 0, changed: 0 })
  })

  it('detects added and removed flows with their cards', () => {
    const from = makeDocument({ flows: [makeFlow({ id: 'old', cards: [makeCard({ id: 'old-card' })], edges: [] })] })
    const to = makeDocument({ flows: [makeFlow({ id: 'new', cards: [makeCard({ id: 'new-card' })], edges: [] })] })
    const diff = diffFeatureMaps(from, to)
    expect(diff.flows.map((flow) => [flow.id, flow.type])).toEqual([
      ['new', 'added'],
      ['old', 'removed'],
    ])
    expect(diff.flows[0]?.cards[0]).toMatchObject({ id: 'new-card', type: 'added' })
    expect(diff.summary.flows).toEqual({ added: 1, removed: 1, changed: 0 })
  })

  it('detects added, removed and changed cards inside a flow', () => {
    const from = makeDocument({ flows: [twoCardFlow()] })
    const to = makeDocument({
      flows: [
        makeFlow({
          cards: [makeCard({ title: 'Card A v2', note: 'renamed' }), makeCard({ id: 'card-c', title: 'Card C' })],
          edges: [],
        }),
      ],
    })
    const cards = diffFeatureMaps(from, to).flows[0]?.cards ?? []
    expect(cards.map((card) => [card.id, card.type])).toEqual([
      ['card-a', 'changed'],
      ['card-c', 'added'],
      ['card-b', 'removed'],
    ])
    expect(cards[0]?.fields).toEqual({
      title: { before: 'Card A', after: 'Card A v2' },
      note: { before: undefined, after: 'renamed' },
    })
  })

  it('ignores how a screenshot was taken, but not the screenshot', () => {
    const withView = (view: object) => makeDocument({ flows: [twoCardFlow({ views: { web: view } })] })
    const before = withView({ image: 'a.png', shot: { build: '1' } })

    expect(isEmptyDiff(diffFeatureMaps(before, withView({ image: 'a.png', shot: { build: '2' } })))).toBe(true)
    expect(isEmptyDiff(diffFeatureMaps(before, withView({ image: 'a.png' })))).toBe(true)
    expect(diffFeatureMaps(before, withView({ image: 'b.png', shot: { build: '2' } })).flows[0]?.cards[0]?.views).toEqual({
      web: { before: { image: 'a.png' }, after: { image: 'b.png' } },
    })
  })

  it('does not call a column new when only how its screenshot was taken is written', () => {
    const withoutViews = makeDocument({ flows: [twoCardFlow({})] })
    const withShotOnly = makeDocument({ flows: [twoCardFlow({ views: { web: { shot: { build: '1' } } } })] })

    expect(isEmptyDiff(diffFeatureMaps(withoutViews, withShotOnly))).toBe(true)
  })

  it('reports kind and cover, and treats a card without a kind as a screen', () => {
    const withCard = (card: Parameters<typeof makeCard>[0]) => makeDocument({ flows: [twoCardFlow(card)] })

    expect(isEmptyDiff(diffFeatureMaps(withCard({}), withCard({ kind: 'screen' })))).toBe(true)
    expect(diffFeatureMaps(withCard({}), withCard({ kind: 'guide', cover: 'web' })).flows[0]?.cards[0]?.fields).toEqual({
      kind: { before: 'screen', after: 'guide' },
      cover: { before: undefined, after: 'web' },
    })
  })

  it('reports 5W1H changes field by field', () => {
    const from = makeDocument({
      flows: [twoCardFlow({ conditions: { who: ['guest'], when: 'signed out', why: 'old reason' } })],
    })
    const to = makeDocument({
      flows: [
        twoCardFlow({
          conditions: { who: ['guest', 'admin'], when: 'signed out', why: 'new reason', ifBlocked: 'redirect to /login' },
        }),
      ],
    })
    const change = diffFeatureMaps(from, to).flows[0]?.cards[0]
    expect(change?.conditions).toEqual({
      who: { before: ['guest'], after: ['guest', 'admin'] },
      why: { before: 'old reason', after: 'new reason' },
      ifBlocked: { before: undefined, after: 'redirect to /login' },
    })
    expect(change?.views).toBeUndefined()
    expect(change?.lifecycle).toBeUndefined()
  })

  it('reports view screenshot and path changes per column, including null to value', () => {
    const from = makeDocument({
      flows: [twoCardFlow({ views: { web: { image: 'a.webp', path: '/a' }, app: null } })],
    })
    const to = makeDocument({
      flows: [twoCardFlow({ views: { web: { image: 'b.webp', path: '/a' }, app: { path: '/app/a' } } })],
    })
    expect(diffFeatureMaps(from, to).flows[0]?.cards[0]?.views).toEqual({
      app: { before: null, after: { path: '/app/a' } },
      web: { before: { image: 'a.webp', path: '/a' }, after: { image: 'b.webp', path: '/a' } },
    })
  })

  it('reports lifecycle and agent changes', () => {
    const from = makeDocument({ flows: [twoCardFlow({ lifecycle: { status: 'draft' }, agent: { routes: ['/a'] } })] })
    const to = makeDocument({
      flows: [
        twoCardFlow({
          lifecycle: { status: 'active', since: '1.1.0' },
          agent: { routes: ['/a'], codeRefs: ['src/a.tsx'] },
        }),
      ],
    })
    const change = diffFeatureMaps(from, to).flows[0]?.cards[0]
    expect(change?.lifecycle).toEqual({
      since: { before: undefined, after: '1.1.0' },
      status: { before: 'draft', after: 'active' },
    })
    expect(change?.agent).toEqual({ codeRefs: { before: undefined, after: ['src/a.tsx'] } })
  })

  it('ignores object key order', () => {
    const from = makeDocument({ flows: [twoCardFlow({ views: { web: { path: '/a', image: 'x' } } })] })
    const to = makeDocument({ flows: [twoCardFlow({ views: { web: { image: 'x', path: '/a' } } })] })
    expect(isEmptyDiff(diffFeatureMaps(from, to))).toBe(true)
  })

  it('detects added, removed and changed edges', () => {
    const from = makeDocument({
      flows: [
        makeFlow({
          cards: [makeCard(), makeCard({ id: 'card-b' }), makeCard({ id: 'card-c' })],
          edges: [
            { from: 'card-a', to: 'card-b', label: 'Next' },
            { from: 'card-b', to: 'card-c' },
          ],
        }),
      ],
    })
    const to = makeDocument({
      flows: [
        makeFlow({
          cards: [makeCard(), makeCard({ id: 'card-b' }), makeCard({ id: 'card-c' })],
          edges: [
            { from: 'card-a', to: 'card-b', label: 'Next', surface: 'web' },
            { from: 'card-a', to: 'card-c', label: 'Skip' },
          ],
        }),
      ],
    })
    const edges = diffFeatureMaps(from, to).flows[0]?.edges ?? []
    expect(edges.map((edge) => [edge.from, edge.to, edge.type])).toEqual([
      ['card-a', 'card-b', 'changed'],
      ['card-a', 'card-c', 'added'],
      ['card-b', 'card-c', 'removed'],
    ])
  })

  it('reports flow-level field changes', () => {
    const from = makeDocument({ flows: [makeFlow({ group: 'Account', starts: ['card-a'] })] })
    const to = makeDocument({ flows: [makeFlow({ group: 'Billing', title: 'Flow A2', starts: ['card-b'] })] })
    expect(diffFeatureMaps(from, to).flows[0]?.fields).toEqual({
      title: { before: 'Flow A', after: 'Flow A2' },
      group: { before: 'Account', after: 'Billing' },
      starts: { before: ['card-a'], after: ['card-b'] },
    })
  })
})

describe('resolveVersionFlows', () => {
  const doc = makeDocument({
    versions: [
      { version: '1.0.0', snapshot: { flows: [makeFlow({ id: 'old' })] } },
      { version: '2.0.0' },
    ],
  })

  it('resolves a snapshot version and "current"', () => {
    expect(resolveVersionFlows(doc, '1.0.0').flows[0]?.id).toBe('old')
    expect(resolveVersionFlows(doc, 'current').flows[0]?.id).toBe('flow-a')
  })

  it('throws for unknown versions and versions without snapshots', () => {
    expect(() => resolveVersionFlows(doc, '3.0.0')).toThrow(VersionResolutionError)
    expect(() => resolveVersionFlows(doc, '2.0.0')).toThrow('has no snapshot')
  })
})
