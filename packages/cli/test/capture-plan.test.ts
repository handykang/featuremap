import { describe, expect, it } from 'vitest'
import { parseFeatureMap } from '@featuremap/schema'
import { parseCaptureConfig, type CaptureConfig } from '../src/capture/config.js'
import { joinUrl, planCaptures, type CaptureOverrides, type CaptureSelection } from '../src/capture/plan.js'

const EVERYTHING: CaptureSelection = { cards: [], flows: [], columns: [] }
const BASE = 'http://localhost:3000'

function makeDocument() {
  return parseFeatureMap({
    schemaVersion: '1.0',
    meta: {
      name: 'Shop',
      lang: 'ko',
      frame: 'desktop',
      currentVersion: '1.0.0',
      columns: [
        { key: 'figma', label: 'Figma', kind: 'figma' },
        { key: 'web', label: 'Web', kind: 'web' },
        { key: 'phone', label: 'Phone', kind: 'web', frame: 'mobile' },
      ],
    },
    flows: [
      {
        id: 'main',
        title: 'Main',
        cards: [
          { id: 'home', title: 'Home', views: { web: { path: '/' }, phone: { path: '/' } } },
          { id: 'cart', title: 'Cart', views: { web: { path: '/cart' }, phone: null } },
        ],
      },
      {
        id: 'more',
        title: 'More',
        cards: [
          { id: 'item', title: 'Item', views: { web: {} }, agent: { routes: ['/items/[id]', '/items/1'] } },
          { id: 'mail', title: 'Mail', views: { web: { path: 'mailto:a@example.com' } } },
          { id: 'none', title: 'None', views: { web: {} } },
        ],
      },
    ],
  })
}

function plan(selection: Partial<CaptureSelection> = {}, config: CaptureConfig = {}, baseUrl: string | undefined = BASE) {
  return planCaptures(makeDocument(), config, { ...EVERYTHING, ...selection }, { baseUrl })
}

const summarize = (items: ReturnType<typeof plan>) =>
  items.map((item) => `${item.cardId}/${item.column} ${item.kind === 'shot' ? item.url : `skip: ${item.reason}`}`)

describe('planCaptures in several languages', () => {
  const inLanguages = (languages: CaptureSelection['languages'], config: CaptureConfig = {}, cards = ['cart']) => plan({ cards, columns: ['web'], languages }, config)
  const settingsOf = (items: ReturnType<typeof plan>) => items.flatMap((item) => (item.kind === 'shot' ? [item.settings] : []))

  it('opens only the default language unless another one is asked for', () => {
    expect(inLanguages(undefined).map(({ language, isTranslation }) => [language, isTranslation])).toEqual([['ko', false]])
    expect(inLanguages(['en', 'ko', 'en']).map(({ language }) => language)).toEqual(['ko', 'en'])
  })

  it('opens the browser in that language, whatever locale is set for the default one, in the same time zone', () => {
    const config: CaptureConfig = { locale: 'ko-KP', languages: { ja: { locale: 'ja-JP-x-test' } } }

    const settings = settingsOf(inLanguages(['ko', 'en', 'ja'], config))

    expect(settings.map(({ locale }) => locale)).toEqual(['ko-KP', 'en-US', 'ja-JP-x-test'])
    expect(new Set(settings.map(({ timezone }) => timezone))).toEqual(new Set(['Asia/Seoul']))
  })

  it.each<[string, CaptureConfig, string]>([
    ['a path function', { languages: { en: { path: (address) => `/en${address}` } } }, `${BASE}/en/cart`],
    ['an address of one card', { languages: { en: { path: (address) => `/en${address}` } }, cards: { cart: { languages: { en: { path: '/en/basket' } } } } }, `${BASE}/en/basket`],
    ['the path of the card in the config', { languages: { en: { path: (address) => `${address}?lang=en` } }, cards: { cart: { path: '/cart/full' } } }, `${BASE}/cart/full?lang=en`],
  ])('finds the address by %s', (_name, config, url) => {
    expect(summarize(inLanguages(['en'], config))).toEqual([`cart/web ${url}`])
  })

  it('uses the site of the language, and does not let the map lead to another one', () => {
    const config: CaptureConfig = { languages: { en: { baseUrl: 'https://en.example.com' } } }
    const withoutOverride = planCaptures(makeDocument(), { baseUrl: BASE, ...config }, { cards: ['cart'], flows: [], columns: ['web'], languages: ['ko', 'en'] }, {})
    const leadingAway = inLanguages(['en'], { languages: { en: { path: () => 'https://other.example.com/' } } })

    expect(summarize(withoutOverride)).toEqual([`cart/web ${BASE}/cart`, 'cart/web https://en.example.com/cart'])
    expect(summarize(leadingAway)).toEqual(['cart/web skip: on another site: put this path in the capture config to allow it: https://other.example.com/'])
  })

  it('stays in the app of a column that has its own site', () => {
    const config: CaptureConfig = { baseUrl: BASE, columns: { web: { baseUrl: 'https://admin.example.com' } }, languages: { en: { baseUrl: 'https://en.example.com' } } }

    expect(summarize(planCaptures(makeDocument(), config, { cards: ['cart'], flows: [], columns: ['web'], languages: ['en'] }, {}))).toEqual(['cart/web https://admin.example.com/cart'])
  })

  it('runs the steps of the language before those of the card, and only in that language', () => {
    const [everywhere, english, card, englishCard] = [() => 1, () => 2, () => 3, () => 4]
    const config: CaptureConfig = {
      afterOpen: everywhere,
      languages: { en: { afterOpen: english } },
      cards: { cart: { afterOpen: card, waitFor: '담기', languages: { en: { afterOpen: englishCard, waitFor: 'Add' } } } },
    }

    const [korean, inEnglish] = settingsOf(inLanguages(['ko', 'en'], config))

    expect(korean).toMatchObject({ afterOpen: [everywhere, card], waitFor: '담기' })
    expect(inEnglish).toMatchObject({ afterOpen: [everywhere, english, card, englishCard], waitFor: 'Add' })
  })

  it('takes the cards of a reused flow once in each language', () => {
    const document = makeDocument()
    const reusing = { id: 'reusing', title: 'Reusing', cards: [], edges: [], uses: ['first', 'second'].map((id) => ({ id, flow: document.flows[0]!.id })) }
    const capture = (flows: typeof document.flows) =>
      planCaptures({ ...document, flows }, { baseUrl: BASE }, { cards: [], flows: [], columns: ['web'], languages: ['ko', 'en'] }, {}).map(({ cardId, language }) => `${cardId} ${language}`)

    expect(capture([...document.flows, reusing])).toEqual(capture(document.flows))
  })

  it('can skip a card in one language only', () => {
    const items = inLanguages(['ko', 'en'], { cards: { cart: { languages: { en: { skip: 'not translated yet' } } } } })

    expect(summarize(items)).toEqual([`cart/web ${BASE}/cart`, 'cart/web skip: not translated yet'])
  })

  it.each([
    [{ languages: { fr: {} } }, /languages/],
    [{ languages: { en: { path: '/en' } } }, /languages\.en\.path: must be a function/],
    [{ imageFormat: 'gif' }, /imageFormat/],
  ])('refuses the config %j', (config, message) => {
    expect(() => parseCaptureConfig(config, 'featuremap.capture.mjs')).toThrow(message)
  })

  it('explains a path function that returns nothing', () => {
    expect(() => inLanguages(['en'], { languages: { en: { path: () => '' } } })).toThrow(/languages\.en\.path .* must return an address for "\/cart"/)
  })
})

describe('planCaptures', () => {
  it('opens every web column address and explains the cards it cannot open', () => {
    expect(summarize(plan())).toEqual([
      `home/web ${BASE}/`,
      `home/phone ${BASE}/`,
      `cart/web ${BASE}/cart`,
      `item/web ${BASE}/items/1`,
      'item/phone skip: no views.phone on this card',
      'mail/web skip: not a web address: mailto:a@example.com',
      'mail/phone skip: no views.phone on this card',
      'none/web skip: no address: set views.web.path or a path in the capture config',
      'none/phone skip: no views.phone on this card',
    ])
  })

  it.each([
    [{ cards: ['cart'] }, ['cart/web']],
    [{ cards: ['home', 'cart'], columns: ['web'] }, ['home/web', 'cart/web']],
    [{ flows: ['main'], columns: ['phone'] }, ['home/phone']],
  ])('narrows the plan to %j', (selection, expected) => {
    expect(plan(selection).map(({ cardId, column }) => `${cardId}/${column}`)).toEqual(expected)
  })

  it.each([
    [{ cards: ['nope'] }, /unknown --card "nope"/],
    [{ flows: ['nope'] }, /unknown --flow "nope"/],
    [{ columns: ['nope'] }, /unknown --column "nope"/],
  ])('rejects %j', (selection, message) => {
    expect(() => plan(selection)).toThrow(message)
  })

  it('rejects a config that names a card missing from the map', () => {
    expect(() => plan({}, { cards: { gone: {} } })).toThrow(/unknown card in the capture config "gone"/)
  })

  it('asks for a base URL when there is none', () => {
    expect(() => planCaptures(makeDocument(), {}, EVERYTHING, {})).toThrow(/--base-url/)
  })

  it('opens another site only when the capture config says so', () => {
    const document = makeDocument()
    const outside = 'https://attacker.example/'
    for (const path of [outside, 'http://[broken']) {
      document.flows[0]!.cards[0]!.views!.web = { path }
      const [item] = planCaptures(document, {}, { ...EVERYTHING, columns: ['web'] }, { baseUrl: BASE })
      expect(item).toMatchObject({ kind: 'skip', reason: expect.stringContaining(path) })
    }

    const allowed = plan({ cards: ['home'], columns: ['web'] }, { cards: { home: { path: outside } } })

    expect(allowed).toMatchObject([{ kind: 'shot', url: outside }])
  })

  it('uses the card address and the skip reason from the config', () => {
    const config = { cards: { none: { path: '/none' }, cart: { skip: 'needs a payment' } } }

    const items = summarize(plan({ cards: ['cart', 'none'], columns: ['web'] }, config))

    expect(items).toEqual(['cart/web skip: needs a payment', `none/web ${BASE}/none`])
  })

  it('lets a card override its column, and a column override the defaults', () => {
    const config: CaptureConfig = {
      locale: 'en-US',
      mask: ['.clock'],
      columns: { web: { theme: 'dark', locale: 'ja-JP' } },
      cards: { home: { locale: 'fr-FR', mask: ['.banner'] } },
    }

    const [home, cart] = plan({ cards: ['home', 'cart'], columns: ['web'] }, config)

    expect(home).toMatchObject({ settings: { locale: 'fr-FR', theme: 'dark', mask: ['.clock', '.banner'] } })
    expect(cart).toMatchObject({ settings: { locale: 'ja-JP', theme: 'dark', mask: ['.clock'] } })
  })

  it('names the environment of the column, and lets the options win', () => {
    const document = makeDocument()
    const config: CaptureConfig = { environment: 'staging', build: '1.0', columns: { phone: { environment: 'preview' } } }
    const labelsWith = (overrides: CaptureOverrides) =>
      planCaptures(document, config, { ...EVERYTHING, cards: ['home'] }, { baseUrl: BASE, ...overrides }).map((item) =>
        item.kind === 'shot' ? [item.column, item.environment, item.build] : [],
      )

    expect(labelsWith({})).toEqual([['web', 'staging', '1.0'], ['phone', 'preview', '1.0']])
    expect(labelsWith({ environment: 'production', build: '2.0' })).toEqual([['web', 'production', '2.0'], ['phone', 'production', '2.0']])
  })

  it('takes the device size from the column frame and the region from the map language', () => {
    const [web, phone] = plan({ cards: ['home'] })

    expect(web).toMatchObject({ settings: { viewport: { width: 1280 }, isMobile: false, locale: 'ko-KR', timezone: 'Asia/Seoul' } })
    expect(phone).toMatchObject({ settings: { viewport: { width: 390 }, isMobile: true } })
  })
})

describe('joinUrl', () => {
  it.each([
    ['http://localhost:3000', '/cart?a=1', 'http://localhost:3000/cart?a=1'],
    ['http://localhost:3000/app/', '/cart', 'http://localhost:3000/app/cart'],
    ['http://localhost:3000', 'https://example.com/a', 'https://example.com/a'],
  ])('joins %s and %s', (base, address, expected) => {
    expect(joinUrl(base, address)).toBe(expected)
  })
})

describe('parseCaptureConfig', () => {
  it('accepts a config with steps', () => {
    const afterOpen = () => undefined

    expect(parseCaptureConfig({ baseUrl: BASE, cards: { home: { afterOpen } } }, 'x').cards?.home?.afterOpen).toBe(afterOpen)
  })

  it.each([
    [{ baseURL: BASE }, /baseURL/],
    [{ baseUrl: 'file:///etc' }, /baseUrl/],
    [{ now: 'yesterday' }, /now/],
    [{ cards: { home: { afterOpen: 'click' } } }, /cards\.home\.afterOpen/],
    [undefined, /not a valid capture config/],
  ])('rejects %j', (raw, message) => {
    expect(() => parseCaptureConfig(raw, 'featuremap.capture.mjs')).toThrow(message)
  })
})
