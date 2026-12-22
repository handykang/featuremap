import { describe, expect, it } from 'vitest'
import { FeatureMapValidationError, accessToConditions, migrateFlowDocs, safeParseFeatureMap } from '../src/index.js'

function flowDocs() {
  return {
    meta: {
      title: 'Legacy App',
      lang: 'ko',
      frame: 'phone',
      columns: [
        { key: 'figma', label: 'Figma', short: 'FG', kind: 'figma' },
        { key: 'web', label: 'Web', kind: 'web' },
        { key: 'app', label: 'App', kind: 'app' },
      ],
      surfaces: ['web', 'app'],
      audiences: { guest: { label: 'Guest', tone: 'neutral' }, member: { label: 'Member' } },
      staleAfterDays: 14,
      figma: { fileKey: 'abc', fileName: 'Legacy' },
      defaults: { webBase: 'https://example.com' },
    },
    flows: [
      {
        id: 'login',
        title: 'Login',
        group: 'Account',
        cards: [
          {
            id: 'form',
            title: '1. Form',
            sub: 'Email',
            same: false,
            access: { who: ['guest'], state: 'signed out', from: 'menu', task: 'sign in', blocked: 'redirect' },
            figma: { node: '1:2', checkedAt: '2026-01-02' },
            web: { image: 'a.png', path: '/login' },
            app: null,
          },
          { id: 'done', title: 'Done', access: { who: ['member'] } },
        ],
        edges: [{ from: 'form', to: 'done', label: 'Sign in', surface: 'web' }],
      },
      {
        id: 'home',
        title: 'Home',
        cards: [{ id: 'form', title: 'Home form', web: { text: 'Not on web', extra: 1 } }],
        edges: [{ from: 'form', to: 'ghost' }],
      },
    ],
  }
}

describe('accessToConditions', () => {
  it('maps every access field to its conditions counterpart', () => {
    const conditions = accessToConditions({ who: ['a'], state: 's', from: 'f', task: 't', blocked: 'b' })

    expect(conditions).toEqual({ who: ['a'], when: 's', where: 'f', what: 't', ifBlocked: 'b' })
  })

  it.each([[undefined], [null], [{}], [{ state: '' }]])('returns undefined for empty access %j', (access) => {
    expect(accessToConditions(access)).toBeUndefined()
  })
})

describe('migrateFlowDocs', () => {
  it('produces a document that passes strict validation', () => {
    const { document } = migrateFlowDocs(flowDocs())

    expect(safeParseFeatureMap(JSON.parse(JSON.stringify(document))).ok).toBe(true)
    expect(document.schemaVersion).toBe('1.0')
  })

  it('maps meta fields and defaults currentVersion to 1.0.0', () => {
    const { document } = migrateFlowDocs(flowDocs())

    expect(document.meta).toMatchObject({ name: 'Legacy App', lang: 'ko', frame: 'phone', staleAfterDays: 14, currentVersion: '1.0.0' })
    expect(document.meta.surfaces).toEqual(['web', 'app'])
  })

  it('uses the --version option as currentVersion', () => {
    expect(migrateFlowDocs(flowDocs(), { version: '2.3.0' }).document.meta.currentVersion).toBe('2.3.0')
  })

  it('moves column objects into views and keeps null columns', () => {
    const card = migrateFlowDocs(flowDocs()).document.flows[0]?.cards[0]

    expect(card?.views).toEqual({
      figma: { node: '1:2', checkedAt: '2026-01-02' },
      web: { image: 'a.png', path: '/login' },
      app: null,
    })
  })

  it('maps access to conditions and sub to subtitle', () => {
    const card = migrateFlowDocs(flowDocs()).document.flows[0]?.cards[0]

    expect(card?.conditions).toEqual({ who: ['guest'], when: 'signed out', where: 'menu', what: 'sign in', ifBlocked: 'redirect' })
    expect(card?.subtitle).toBe('Email')
  })

  it('renames card ids reused across flows and reports it', () => {
    const { document, report } = migrateFlowDocs(flowDocs())

    expect(document.flows[1]?.cards[0]?.id).toBe('home-form')
    expect(report.reviewNotes.some((note) => note.includes('renamed to "home-form"'))).toBe(true)
  })

  it('drops edges to missing cards and keeps valid edges', () => {
    const { document, report } = migrateFlowDocs(flowDocs())

    expect(document.flows[0]?.edges).toEqual([{ from: 'form', to: 'done', label: 'Sign in', surface: 'web' }])
    expect(document.flows[1]?.edges).toEqual([])
    expect(report.edges).toBe(1)
  })

  it('reports dropped fields for manual review and counts the result', () => {
    const { report } = migrateFlowDocs(flowDocs())

    expect(report).toMatchObject({ flows: 2, cards: 3 })
    expect(report.reviewNotes.join('\n')).toContain('meta.figma')
    expect(report.reviewNotes.join('\n')).toContain('same')
    expect(report.reviewNotes.join('\n')).toContain('home/form.web.extra')
  })

  it('adds audiences that cards use but meta forgot', () => {
    const raw = flowDocs()
    raw.flows[0]!.cards[1] = { id: 'done', title: 'Done', access: { who: ['admin'] } } as never

    const { document } = migrateFlowDocs(raw)

    expect(document.meta.audiences.admin).toEqual({ label: 'admin' })
  })

  it.each([[null], [{}], [{ meta: {}, flows: 'x' }]])('rejects non flow-docs input %j', (raw) => {
    expect(() => migrateFlowDocs(raw)).toThrow(FeatureMapValidationError)
  })

  it('rejects an invalid version label', () => {
    expect(() => migrateFlowDocs(flowDocs(), { version: 'bad version' })).toThrow(FeatureMapValidationError)
  })
})
