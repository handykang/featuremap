import { describe, expect, it } from 'vitest'
import { listFieldsHiddenFromReaders, parseFeatureMap, toReaderDocument, type FeatureMapDocument } from '../src/index.js'

const SECRET = 'SECRET'
const TIMELINE = { startsAt: 0, endsAt: 2 }

function makeFullDocument(): FeatureMapDocument {
  return {
    schemaVersion: '1.0',
    meta: {
      name: 'Shop',
      lang: 'ko',
      frame: 'desktop',
      currentVersion: '1.0.0',
      columns: [
        { key: 'design', label: 'Design', short: SECRET, kind: 'figma' },
        { key: 'web', label: '웹', short: SECRET, kind: 'web' },
        { key: 'app', label: '앱', short: SECRET, kind: 'app', frame: 'phone' },
      ],
      surfaces: ['web', 'app'],
      audiences: { admin: { label: `Admin ${SECRET}` } },
      staleAfterDays: 7,
    },
    versions: [{ version: '1.0.0', releasedAt: '2026-01-01', summary: SECRET, snapshot: `versions/${SECRET}.json` }],
    flows: [
      {
        id: 'order',
        title: '주문',
        subtitle: '고르고 결제하기',
        group: '구매',
        cards: [
          {
            id: 'cart',
            title: '장바구니',
            subtitle: '담은 상품',
            code: `${SECRET}-1`,
            kind: 'screen',
            cover: 'web',
            position: { col: 0, row: 0 },
            keywords: [SECRET],
            note: SECRET,
            surface: 'web',
            lifecycle: { status: 'active', since: '0.9.0' },
            conditions: {
              who: ['admin'],
              where: '오른쪽 위 장바구니 단추',
              what: '담은 상품을 확인한다',
              when: '상품을 담았을 때',
              why: SECRET,
              how: SECRET,
              ifBlocked: SECRET,
            },
            agent: {
              routes: [`/${SECRET}`],
              codeRefs: [`src/${SECRET}.ts`],
              guards: [SECRET],
              testRefs: [`${SECRET}.test.ts`],
            },
            views: {
              design: { node: `${SECRET}:1`, image: `${SECRET}.png` },
              web: {
                path: `/${SECRET}`,
                image: 'cart.webp',
                checkedAt: '2026-01-01',
                note: SECRET,
                shot: {
                  source: 'capture',
                  environment: SECRET,
                  build: SECRET,
                  capturedAt: '2026-01-02',
                  verification: 'rejected',
                  masked: false,
                  fingerprint: `sha256:${'0'.repeat(64)}`,
                },
              },
              app: { text: SECRET },
            },
          },
          { id: 'pay', title: '결제', cover: 'design' },
        ],
        starts: ['pay'],
        edges: [{ from: 'cart', to: 'pay', label: '결제하기', surface: 'web' }],
      },
    ],
    replays: [
      {
        id: 'buy',
        title: '사기',
        video: 'buy.webm',
        size: { width: 1280, height: 800 },
        recordedAt: '2026-01-01',
        steps: [{ card: 'cart', title: '누르기', ...TIMELINE, action: { type: 'click', at: 1, x: 0.5, y: 0.5 } }],
      },
    ],
    stories: [
      {
        id: 'first-order',
        title: '첫 주문',
        subtitle: '담고 결제하기',
        steps: [{ card: 'cart', column: 'app' }, { card: 'pay', column: 'design' }, { card: 'cart' }],
      },
    ],
  }
}

describe('toReaderDocument', () => {
  it('starts from a valid feature map', () => {
    expect(() => parseFeatureMap(makeFullDocument())).not.toThrow()
  })

  it('leaves no developer field in the document', () => {
    const text = JSON.stringify(toReaderDocument(makeFullDocument()))

    expect(text).not.toContain(SECRET)
    for (const field of ['agent', 'codeRefs', 'guards', 'testRefs', 'who', 'why', 'how', 'checkedAt', 'recordedAt', 'snapshot', 'lifecycle', 'surface', 'shot', 'environment', 'build', 'capturedAt', 'verification', 'masked', 'fingerprint']) {
      expect(text).not.toContain(`"${field}"`)
    }
  })

  it('keeps what a reader sees', () => {
    const { flows, replays, meta } = toReaderDocument(makeFullDocument())

    expect(meta).toMatchObject({ name: 'Shop', lang: 'ko' })
    expect(meta.columns.map(({ key }) => key)).toEqual(['web', 'app'])
    expect(flows[0]).toMatchObject({ title: '주문', subtitle: '고르고 결제하기', group: '구매', starts: ['pay'], edges: [{ from: 'cart', to: 'pay', label: '결제하기' }] })
    expect(flows[0]?.cards[0]).toEqual({
      id: 'cart',
      title: '장바구니',
      subtitle: '담은 상품',
      cover: 'web',
      position: { col: 0, row: 0 },
      conditions: { what: '담은 상품을 확인한다', when: '상품을 담았을 때', where: '오른쪽 위 장바구니 단추' },
      views: { web: { image: 'cart.webp' } },
    })
    expect(replays?.[0]).toMatchObject({ id: 'buy', video: 'buy.webm' })
  })

  it('keeps saved stories without the hidden columns', () => {
    const { stories } = toReaderDocument(makeFullDocument())

    expect(stories).toEqual([
      {
        id: 'first-order',
        title: '첫 주문',
        subtitle: '담고 결제하기',
        steps: [{ card: 'cart', column: 'app' }, { card: 'pay' }, { card: 'cart' }],
      },
    ])
  })

  it('drops a cover that points at a hidden column', () => {
    expect(toReaderDocument(makeFullDocument()).flows[0]?.cards[1]).not.toHaveProperty('cover')
  })

  it('keeps the design column when it is the only one', () => {
    const full = makeFullDocument()
    const designOnly = { ...full, meta: { ...full.meta, columns: full.meta.columns.slice(0, 1) } }

    expect(toReaderDocument(designOnly).meta.columns).toEqual([{ key: 'design', label: 'Design', kind: 'figma' }])
  })

  it('is a valid feature map and does not change when applied twice', () => {
    const reader = toReaderDocument(makeFullDocument())

    expect(parseFeatureMap(reader)).toEqual(reader)
    expect(toReaderDocument(reader)).toEqual(reader)
  })
})

describe('listFieldsHiddenFromReaders', () => {
  it('counts the cards whose text a reader never sees', () => {
    const hidden = listFieldsHiddenFromReaders(makeFullDocument())

    expect(hidden).toContainEqual({ field: 'conditions.why', cards: 1 })
    expect(hidden.map(({ field }) => field).sort()).toEqual(
      ['agent', 'code', 'conditions.how', 'conditions.ifBlocked', 'conditions.who', 'conditions.why', 'cover', 'keywords', 'kind', 'lifecycle', 'note', 'surface', 'views.note', 'views.shot', 'views.text'],
    )
  })

  it('is empty for a document a reader sees in full', () => {
    expect(listFieldsHiddenFromReaders(toReaderDocument(makeFullDocument()))).toEqual([])
  })
})
