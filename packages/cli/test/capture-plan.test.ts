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
