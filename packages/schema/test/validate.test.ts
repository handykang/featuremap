import { describe, expect, it } from 'vitest'
import { FeatureMapValidationError, parseFeatureMap, safeParseFeatureMap } from '../src/index.js'
import { makeCard, makeFlow, makeRawDocument } from './factories.js'

function issuesOf(raw: unknown): string[] {
  const result = safeParseFeatureMap(raw)
  return result.ok ? [] : result.issues.map((issue) => `${issue.path}: ${issue.message}`)
}

describe('parseFeatureMap', () => {
  it('applies defaults for lang, staleAfterDays, versions and edges', () => {
    const doc = parseFeatureMap(
      makeRawDocument({ flows: [{ id: 'f', title: 'F', cards: [{ id: 'c', title: 'C' }] }] }),
    )
    expect(doc.meta.lang).toBe('en')
    expect(doc.meta.staleAfterDays).toBe(30)
    expect(doc.versions).toEqual([])
    expect(doc.flows[0]?.edges).toEqual([])
  })

  it('accepts a full 5W1H conditions block and allows every field to be omitted', () => {
    const doc = parseFeatureMap(
      makeRawDocument({
        flows: [
          makeFlow({
            cards: [
              makeCard({
                id: 'card-a',
                conditions: { who: ['guest'], when: 'a', where: 'b', what: 'c', why: 'd', how: 'e', ifBlocked: 'f' },
              }),
              makeCard({ id: 'card-b', conditions: {} }),
            ],
          }),
        ],
      }),
    )
    expect(doc.flows[0]?.cards[0]?.conditions?.ifBlocked).toBe('f')
  })

  it('rejects unknown fields at every level (strict)', () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ['top level', { extra: 1 }],
      ['meta', { meta: { ...(makeRawDocument().meta as object), titel: 'typo' } }],
      ['card', { flows: [makeFlow({ cards: [{ ...makeCard(), subTitle: 'typo' } as never] })] }],
      ['conditions', { flows: [makeFlow({ cards: [makeCard({ conditions: { whom: ['guest'] } as never })] })] }],
      ['view', { flows: [makeFlow({ cards: [makeCard({ views: { web: { imag: 'x' } } as never })] })] }],
      ['edge', { flows: [makeFlow({ edges: [{ from: 'card-a', to: 'card-b', lable: 'x' } as never] })] }],
    ]
    for (const [name, overrides] of cases) {
      expect(issuesOf(makeRawDocument(overrides)), name).not.toEqual([])
    }
  })

  it('rejects a wrong schemaVersion, status and date format', () => {
    expect(issuesOf(makeRawDocument({ schemaVersion: '2.0' }))).not.toEqual([])
    const badStatus = makeFlow({ cards: [makeCard({ lifecycle: { status: 'gone' as never } })] })
    expect(issuesOf(makeRawDocument({ flows: [badStatus] }))).not.toEqual([])
    const badDate = makeFlow({ cards: [makeCard({ views: { web: { checkedAt: '12/01/2026' } } })] })
    expect(issuesOf(makeRawDocument({ flows: [badDate] }))).not.toEqual([])
  })

  it('reports duplicate flow ids and duplicate card ids', () => {
    const issues = issuesOf(
      makeRawDocument({
        flows: [
          makeFlow({ id: 'dup' }),
          makeFlow({ id: 'dup', cards: [makeCard({ id: 'card-a' })], edges: [] }),
        ],
      }),
    )
    expect(issues).toContain('flows: duplicate flow id "dup"')
    expect(issues).toContain('flows: duplicate card id "card-a"')
  })

  it('accepts the cards a flow starts with, and reports the ones that are missing', () => {
    const issuesWith = (starts: unknown) => issuesOf(makeRawDocument({ flows: [{ ...makeFlow(), starts }] }))

    expect(issuesWith(undefined)).toEqual([])
    expect(issuesWith(['card-b', 'card-a'])).toEqual([])
    expect(issuesWith(['card-a', 'ghost'])).toEqual(['flows[0].starts[1]: card "ghost" does not exist in this flow'])
    expect(issuesWith([])).toHaveLength(1)
  })

  it('reports edges that point to missing cards', () => {
    const flow = makeFlow({ edges: [{ from: 'card-a', to: 'ghost' }, { from: 'ghost-2', to: 'card-b' }] })
    const issues = issuesOf(makeRawDocument({ flows: [flow] }))
    expect(issues).toContain('flows[0].edges[0].to: card "ghost" does not exist in this flow')
    expect(issues).toContain('flows[0].edges[1].from: card "ghost-2" does not exist in this flow')
  })

  it('reports conditions.who keys that are not in meta.audiences', () => {
    const flow = makeFlow({ cards: [makeCard({ conditions: { who: ['guest', 'stranger'] } })] , edges: [] })
    expect(issuesOf(makeRawDocument({ flows: [flow] }))).toEqual([
      'flows[0].cards[0].conditions.who[1]: audience "stranger" is not a key of meta.audiences',
    ])
  })

  it('reports views keys that are not in meta.columns', () => {
    const flow = makeFlow({ cards: [makeCard({ views: { web: null, tablet: { path: '/x' } } })], edges: [] })
    expect(issuesOf(makeRawDocument({ flows: [flow] }))).toEqual([
      'flows[0].cards[0].views.tablet: column "tablet" is not a key of meta.columns',
    ])
  })

  it('reports surfaces that are not columns and card or edge surfaces that are not surfaces', () => {
    const meta = { ...(makeRawDocument().meta as object), surfaces: ['web', 'tv'] }
    const flow = makeFlow({
      cards: [makeCard({ surface: 'app' }), makeCard({ id: 'card-b', surface: 'kiosk' })],
      edges: [{ from: 'card-a', to: 'card-b', surface: 'kiosk' }],
    })
    const issues = issuesOf(makeRawDocument({ meta, flows: [flow] }))
    expect(issues).toContain('meta.surfaces[1]: surface "tv" is not a key of meta.columns')
    expect(issues).toContain('flows[0].cards[0].surface: surface "app" is not one of meta.surfaces')
    expect(issues).toContain('flows[0].edges[0].surface: surface "kiosk" is not "both" or one of meta.surfaces')
  })

  it('throws FeatureMapValidationError carrying every issue', () => {
    const flow = makeFlow({ edges: [{ from: 'x', to: 'y' }] })
    try {
      parseFeatureMap(makeRawDocument({ flows: [flow] }))
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(FeatureMapValidationError)
      expect((error as FeatureMapValidationError).issues).toHaveLength(2)
    }
  })

  it('validates inline snapshot flows structurally', () => {
    const versions = [{ version: '0.9.0', snapshot: { flows: [makeFlow({ edges: [{ from: 'a', to: 'b' }] })] } }]
    expect(issuesOf(makeRawDocument({ versions }))).toContain(
      'versions[0].snapshot.flows[0].edges[0].from: card "a" does not exist in this flow',
    )
  })

  it('rejects duplicate version labels', () => {
    const versions = [{ version: '1.0.0' }, { version: '1.0.0' }]
    expect(issuesOf(makeRawDocument({ versions }))).toContain('versions: duplicate version "1.0.0"')
  })
})

describe('card kind, cover and shot', () => {
  const issuesFor = (card: object) => {
    const result = safeParseFeatureMap(makeRawDocument({ flows: [{ id: 'f', title: 'F', cards: [{ id: 'c', title: 'C', ...card }] }] }))
    return result.ok ? [] : result.issues.map(({ path }) => path)
  }
  const withShot = (shot: object) => issuesFor({ views: { app: { shot } } })
  const SHOT = {
    source: 'capture',
    environment: 'staging',
    build: '1.4.0-rc2',
    capturedAt: '2026-01-01',
    verification: 'unchecked',
    masked: true,
    fingerprint: `sha256:${'0a'.repeat(32)}`,
  }

  it('accepts them, and a cover column that has no image yet', () => {
    expect(issuesFor({ kind: 'guide', cover: 'app' })).toEqual([])
    expect(withShot(SHOT)).toEqual([])
    expect(withShot({})).toEqual([])
  })

  it('rejects an unknown kind and a cover that is not a column', () => {
    expect(issuesFor({ kind: 'note' })).toEqual(['flows[0].cards[0].kind'])
    expect(issuesFor({ cover: 'tv' })).toEqual(['flows[0].cards[0].cover'])
  })

  it.each([
    ['environment', 'https://staging.example.com'],
    ['environment', 'staging\nhttps://staging.example.com'],
    ['source', 'camera'],
    ['verification', 'maybe'],
    ['capturedAt', 'yesterday'],
    ['masked', 'yes'],
    ['fingerprint', 'sha256:123'],
    ['verifiedBy', 'someone'],
  ])('rejects shot.%s "%s"', (field, value) => {
    expect(withShot({ [field]: value })).toHaveLength(1)
  })
})
