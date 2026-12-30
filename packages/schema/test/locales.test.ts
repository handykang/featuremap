import { describe, expect, it } from 'vitest'
import {
  describeTextPath,
  diffFeatureMaps,
  isEmptyDiff,
  listMapLanguages,
  listOriginals,
  localizeDiff,
  localizeMap,
  parseFeatureMap,
  safeParseFeatureMap,
  toReaderDocument,
  withTranslations,
  type FeatureMapDocument,
  type Flow,
  type Locale,
} from '../src/index.js'

const EVERY_TEXT = ['when', 'where', 'what', 'why', 'how', 'ifBlocked'] as const

function makeMap(): FeatureMapDocument {
  return parseFeatureMap({
    schemaVersion: '1.0',
    meta: {
      name: '사진 가게',
      lang: 'ko',
      frame: 'desktop',
      currentVersion: '2.0.0',
      columns: [
        { key: 'design', label: '시안', short: '시', kind: 'figma' },
        { key: 'web', label: '웹', short: '웹', kind: 'web' },
      ],
      audiences: { guest: { label: '손님' } },
    },
    versions: [{ version: '2.0.0', title: '두 번째', summary: '결제를 더함' }],
    flows: [
      {
        id: 'order',
        title: '주문',
        subtitle: '고르고 결제',
        group: '구매',
        cards: [
          {
            id: 'cart',
            title: '장바구니',
            subtitle: '담은 상품',
            note: '메모',
            keywords: ['담기', '상품'],
            conditions: { who: ['guest'], when: '언제', where: '어디', what: '무엇', why: '왜', how: '어떻게', ifBlocked: '막히면' },
            views: { web: { image: 'cart.webp', note: '화면 메모', text: '화면 글', shot: { build: '7' } }, design: { image: 'cart-design.webp', note: '시안 메모' } },
            agent: { codeRefs: ['src/cart.ts'], routes: ['/장바구니'], guards: ['로그인한 손님만', '상품이 있을 때만'], testRefs: ['장바구니.test.ts'] },
          },
          { id: 'pay', title: '결제' },
        ],
        edges: [
          { from: 'cart', to: 'pay', label: '바로 결제' },
          { from: 'cart', to: 'pay', label: '나중에 결제' },
        ],
      },
      { id: 'admin', title: '관리', group: '운영', cards: [{ id: 'orders', title: '주문 목록' }], edges: [] },
    ],
    stories: [{ id: 'first', title: '첫 주문', subtitle: '처음부터', steps: [{ card: 'cart' }] }],
    replays: [
      {
        id: 'buy',
        title: '사는 법',
        video: 'buy.webm',
        size: { width: 10, height: 10 },
        steps: [{ card: 'cart', title: '담기', startsAt: 0, endsAt: 1, action: { type: 'click', at: 0, x: 0, y: 0 } }],
      },
    ],
  })
}

function translateEverything(document: FeatureMapDocument): Locale {
  const locale: Locale = {}
  for (const { path, text, kind } of listOriginals(document).values()) {
    const shown = kind === 'image' ? `en-${String(text)}` : Array.isArray(text) ? text.map((part) => `EN ${part}`) : `EN ${String(text)}`
    path.reduce<Record<string, unknown>>((tree, key, index) => {
      tree[key] ??= index === path.length - 1 ? shown : {}
      return tree[key] as Record<string, unknown>
    }, locale as Record<string, unknown>)
  }
  return locale
}

const withEnglish = (locale: Locale, document = makeMap()): FeatureMapDocument => ({ ...document, locales: { en: locale } })
const localize = (document: FeatureMapDocument) => localizeMap(document, 'en').document

describe('the texts of a map', () => {
  it('leaves no Korean text that people read once every listed text is translated', () => {
    const document = makeMap()

    const shown = localize(withEnglish(translateEverything(document), document))

    const leftKorean: string[] = []
    JSON.stringify(shown, (key, value: unknown) => {
      if (key === 'routes' || key === 'testRefs') return undefined
      if (typeof value === 'string' && key !== 'sourceLabel' && /[가-힣]/.test(value) && !value.startsWith('EN ')) leftKorean.push(value)
      return value
    })
    expect(leftKorean).toEqual([])
    expect(shown.flows[0]?.cards[0]?.conditions).toMatchObject(Object.fromEntries(EVERY_TEXT.map((field) => [field, expect.stringMatching(/^EN /)])))
    expect(shown.meta).toMatchObject({ lang: 'en', name: 'EN 사진 가게', audiences: { guest: { label: 'EN 손님' } } })
    expect(shown.replays?.[0]).toMatchObject({ title: 'EN 사는 법', steps: [{ title: 'EN 담기' }] })
  })

  it('keeps the structure, the code links and the keys as they are', () => {
    const document = makeMap()

    const shown = localize(withEnglish(translateEverything(document), document))

    const [before, after] = [document, shown].map(({ flows }) => flows.map(({ id, cards, edges }) => ({ id, cards: cards.map(({ id, agent: { guards: _guards, ...code } = {}, conditions }) => ({ id, code, who: conditions?.who })), edges: edges.map(({ from, to }) => [from, to]) })))
    expect(after).toEqual(before)
  })

  it.each([
    [['cards', 'home', 'title'], 'cards.home.title'],
    [['versions', '1.0.0', 'title'], "versions['1.0.0'].title"],
    [['flows', 'a', 'edges', 'b', 'c', "it's"], "flows.a.edges.b.c['it\\'s']"],
  ])('names %j as %s', (path, name) => {
    expect(describeTextPath(path)).toBe(name)
  })
})

describe('one language of a map', () => {
  it('shows the default text for each field without a translation and lists it', () => {
    const document = withEnglish({ cards: { cart: { title: 'Cart', subtitle: '  ', keywords: [], conditions: { why: '' } } } })

    const { document: shown, untranslated } = localizeMap(document, 'en')

    expect(shown.flows[0]?.cards[0]).toMatchObject({ title: 'Cart', subtitle: '담은 상품', keywords: ['담기', '상품'], conditions: { why: '왜' } })
    expect(untranslated).toContain('담은 상품')
    expect(untranslated).not.toContain('Cart')
  })

  it('returns the very same map when it has no such language', () => {
    const document = makeMap()

    expect(localizeMap(document, 'ja').document).toBe(document)
    expect(localizeMap(withEnglish({ meta: { name: 'Shop' } }), 'ja').document.meta).toMatchObject({ lang: 'ko', name: '사진 가게' })
  })

  it('keeps each of several lines between two cards with its own translation after they are reordered', () => {
    const edges = { cart: { pay: { '바로 결제': 'Pay now', '나중에 결제': 'Pay later' } } }
    const document = makeMap()
    document.flows[0]!.edges.reverse()

    const labels = localize(withEnglish({ flows: { order: { edges } } }, document)).flows[0]?.edges.map(({ label }) => label)

    expect(labels).toEqual(['Pay later', 'Pay now'])
  })

  it('does not put an old translation on a line that was renamed', () => {
    const document = makeMap()
    document.flows[0]!.edges[0]!.label = '지금 결제'

    const shown = localize(withEnglish({ flows: { order: { edges: { cart: { pay: { '바로 결제': 'Pay now' } } } } } }, document))

    expect(shown.flows[0]?.edges[0]?.label).toBe('지금 결제')
  })

  it('shows the rules of a screen in the language, and all originals when a rule would be lost', () => {
    const guardsWith = (guards: string[]) => localize(withEnglish({ cards: { cart: { agent: { guards } } } })).flows[0]?.cards[0]?.agent?.guards

    expect(guardsWith(['Signed-in guests', 'Needs an item'])).toEqual(['Signed-in guests', 'Needs an item'])
    expect(guardsWith(['Signed-in guests'])).toEqual(['로그인한 손님만', '상품이 있을 때만'])
    expect(guardsWith(['Signed-in guests', ''])).toEqual(['로그인한 손님만', '상품이 있을 때만'])
  })

  it('shows when its own screenshot was taken and whether it was checked', () => {
    const own = { image: 'cart.en.webp', checkedAt: '2026-02-02', shot: { verification: 'verified' as const, masked: false } }
    const document = parseFeatureMap(withEnglish({ cards: { cart: { views: { web: own } } } }))

    expect(localize(document).flows[0]?.cards[0]?.views?.web).toMatchObject(own)
  })

  it('uses its own screenshot when there is one, without the record of the default screenshot', () => {
    const shown = localize(withEnglish({ cards: { cart: { views: { web: { image: 'cart.en.webp' } } } } }))

    expect(shown.flows[0]?.cards[0]?.views).toMatchObject({ web: { image: 'cart.en.webp' }, design: { image: 'cart-design.webp' } })
    expect(shown.flows[0]?.cards[0]?.views?.web).not.toHaveProperty('shot')
  })

  it('is offered only when something is translated', () => {
    expect(listMapLanguages(makeMap())).toEqual(['ko'])
    expect(listMapLanguages({ ...makeMap(), locales: { en: { cards: { cart: { title: '' } } }, ja: { cards: { cart: { title: 'カート' } } } } })).toEqual(['ko', 'ja'])
  })
})

describe('an earlier version in another language', () => {
  const makeVersioned = (change: (flows: Flow[]) => void, locale: Locale): FeatureMapDocument => {
    const document = withEnglish(locale)
    const earlier = structuredClone(document.flows)
    change(earlier)
    return { ...document, versions: [{ version: '1.0.0', snapshot: { flows: earlier } }, ...document.versions] }
  }
  const flowsOf = (document: FeatureMapDocument) => (document.versions[0]?.snapshot as { flows: Flow[] }).flows
  const LOCALE: Locale = {
    groups: { 구매: 'Shopping' },
    flows: { order: { edges: { cart: { pay: { '바로 결제': 'Pay now', '예전 이름': 'Old name' } } } } },
    cards: { cart: { title: 'Cart', note: 'Note', views: { web: { image: 'cart.en.webp' } } } },
  }

  it('takes the translation of today only where the original is the same', () => {
    const document = makeVersioned(([order]) => {
      order!.group = '사기'
      order!.edges[1]!.label = '예전 이름'
      Object.assign(order!.cards[0]!, { title: '바구니' })
      order!.cards[0]!.views!.web!.image = 'cart-old.webp'
    }, LOCALE)

    const [order] = flowsOf(localize(document))

    expect(order?.cards[0]).toMatchObject({ title: '바구니', note: 'Note', views: { web: { image: 'cart-old.webp' } } })
    expect(order?.edges.map(({ label }) => label)).toEqual(['Pay now', '예전 이름'])
    expect(order?.group).toBe('사기')
  })

  it('counts no change when only translations changed', () => {
    const document = makeVersioned(() => {}, LOCALE)
    const shown = localize(document)

    expect(isEmptyDiff(diffFeatureMaps({ flows: flowsOf(document) }, document))).toBe(true)
    expect(isEmptyDiff(diffFeatureMaps({ flows: flowsOf(shown) }, shown))).toBe(true)
  })

  it('shows the changes that were found in the originals in the chosen language', () => {
    const document = makeVersioned(([order]) => {
      order!.cards[0]!.title = 'Cart'
      order!.edges[0]!.label = '사기'
    }, LOCALE)
    const shown = localize(document)
    const original = { before: flowsOf(document), after: document.flows }

    const diff = localizeDiff(diffFeatureMaps({ flows: original.before }, { flows: original.after }), original, { before: flowsOf(shown), after: shown.flows })

    expect(diff.summary.cards.changed).toBe(1)
    expect(diff.flows[0]?.cards[0]).toMatchObject({ title: 'Cart', fields: { title: { before: 'Cart', after: 'Cart' } } })
    expect(diff.flows[0]?.edges).toMatchObject([{ type: 'added', label: 'Pay now' }, { type: 'removed', label: '사기' }])
  })
})

describe('translations in what is published', () => {
  it('has neither the rules of a screen nor the record of a screenshot in a reader map', () => {
    const cart = { title: 'Cart', agent: { guards: ['SECRET rule', 'SECRET'] }, views: { web: { image: 'en.webp', checkedAt: '2026-02-02', shot: { build: 'SECRET' } } } }

    const reader = toReaderDocument(withEnglish({ cards: { cart } }))

    expect(JSON.stringify(reader)).not.toContain('SECRET')
    expect(reader.locales?.en?.cards).toEqual({ cart: { title: 'Cart', views: { web: { image: 'en.webp' } } } })
  })

  it('has none of the fields a reader does not see, in any language', () => {
    const document = makeMap()
    const secret = (locale: Locale): Locale => JSON.parse(JSON.stringify(locale).replaceAll('EN 왜', 'SECRET').replaceAll('EN 어떻게', 'SECRET').replaceAll('EN 막히면', 'SECRET').replaceAll(/EN [^"]*메모|EN 화면 글|EN 담기","EN 상품|en-cart-design\.webp|EN 시안|EN 손님|EN 두 번째|EN 결제를 더함/g, 'SECRET')) as Locale
    const translated = { ...document, locales: { en: secret(translateEverything(document)) } }
    expect(JSON.stringify(translated).match(/SECRET/g)!.length).toBeGreaterThan(8)

    const reader = toReaderDocument(translated)

    expect(JSON.stringify(reader)).not.toContain('SECRET')
    expect(reader.locales?.en?.cards?.cart).toEqual({ title: 'EN 장바구니', subtitle: 'EN 담은 상품', conditions: { when: 'EN 언제', where: 'EN 어디', what: 'EN 무엇' }, views: { web: { image: 'en-cart.webp' } } })
    expect(reader.locales?.en?.replays).toEqual({ buy: { title: 'EN 사는 법', steps: { cart: { 담기: 'EN 담기' } } } })
  })

  it('has no language of which a reader sees nothing', () => {
    const reader = toReaderDocument(withEnglish({ cards: { cart: { note: 'Secret' } } }))

    expect(reader).not.toHaveProperty('locales')
  })

  it('keeps no recorded originals and nothing about cards that are not there', () => {
    const locale: Locale = { cards: { cart: { title: 'Cart' }, orders: { title: 'Orders' } }, source: { 'cards.orders.title': { text: '주문 목록', fingerprint: '0'.repeat(12) } } }
    const document = makeMap()

    const chosen = withTranslations({ ...document, flows: document.flows.slice(0, 1) }, { en: locale })

    expect(chosen.locales).toEqual({ en: { cards: { cart: { title: 'Cart' } } } })
  })
})

describe('checking translations', () => {
  const issuesOf = (locales: unknown) => {
    const result = safeParseFeatureMap({ ...makeMap(), locales })
    return result.ok ? [] : result.issues.map(({ path, message }) => `${path}: ${message}`)
  }

  it.each([
    ['a card', { cards: { gone: { title: 'Gone', note: 'Gone' } } }, 'locales.en.cards.gone: card "gone" does not exist in any flow'],
    ['a flow', { flows: { gone: { title: 'Gone' } } }, 'locales.en.flows.gone: flow "gone" does not exist'],
    ['a line', { flows: { order: { edges: { pay: { cart: { 뒤로: 'Back' } } } } } }, 'locales.en.flows.order.edges.pay.cart: no edge goes from "pay" to "cart" in this flow'],
    ['a column', { meta: { columns: { tv: { label: 'TV' } } } }, 'locales.en.meta.columns.tv: column "tv" is not a key of meta.columns'],
    ['an audience', { meta: { audiences: { boss: { label: 'Boss' } } } }, 'locales.en.meta.audiences.boss: audience "boss" is not a key of meta.audiences'],
    ['a column of a card', { cards: { cart: { views: { tv: { note: 'TV' } } } } }, 'locales.en.cards.cart.views.tv: column "tv" is not a key of meta.columns'],
    ['a default image', { cards: { pay: { views: { web: { image: 'pay.en.webp' } } } } }, 'locales.en.cards.pay.views.web.image: the card has no default image in this column'],
    ['a record without an image', { cards: { cart: { views: { web: { shot: { build: '1' } } } } } }, 'locales.en.cards.cart.views.web.shot: describes the image of this language, but there is no image'],
    ['an image that is also the default one', { cards: { cart: { views: { web: { image: 'a.webp', sameAsDefault: true } } } } }, 'locales.en.cards.cart.views.web.sameAsDefault: this language has its own image here, so remove one of the two'],
    ['a story', { stories: { gone: { title: 'Gone' } } }, 'locales.en.stories.gone: story "gone" does not exist'],
    ['a replay', { replays: { gone: { title: 'Gone' } } }, 'locales.en.replays.gone: replay "gone" does not exist'],
    ['a step', { replays: { buy: { steps: { pay: { 담기: 'Add' } } } } }, 'locales.en.replays.buy.steps.pay: no step of this replay shows card "pay"'],
    ['a version', { versions: { '9.9.9': { title: 'Nine' } } }, `locales.en.versions['9.9.9']: version "9.9.9" is not listed in versions[]`],
  ])('reports a translation of %s that is not in the map', (_target, en, issue) => {
    expect(issuesOf({ en })).toEqual([issue])
  })

  it.each([
    ['agent', { cards: { cart: { agent: { codeRefs: ['a.ts'] } } } }],
    ['position', { cards: { cart: { position: { col: 0, row: 0 } } } }],
    ['lifecycle', { cards: { cart: { lifecycle: { status: 'draft' } } } }],
    ['who', { cards: { cart: { conditions: { who: ['guest'] } } } }],
    ['routes', { cards: { cart: { agent: { routes: ['/cart'] } } } }],
    ['testRefs', { cards: { cart: { agent: { testRefs: ['a.test.ts'] } } } }],
    ['path', { cards: { cart: { views: { web: { path: '/en' } } } } }],
    ['releasedAt', { versions: { '2.0.0': { releasedAt: '2026-01-01' } } }],
  ])('refuses %s, which is not text', (field, en) => {
    expect(issuesOf({ en }).join()).toContain(field)
  })

  it('refuses translations into the default language and into unknown languages', () => {
    expect(issuesOf({ ko: {} })).toEqual([expect.stringContaining('default language')])
    expect(issuesOf({ fr: {} })).toEqual([expect.stringContaining('fr')])
  })

  it('accepts blank texts of a template even when their card is gone', () => {
    expect(issuesOf({ en: { cards: { gone: { title: '' } } } })).toEqual([])
  })
})
