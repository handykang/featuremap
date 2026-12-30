import { describe, expect, it } from 'vitest'
import {
  diffFeatureMaps,
  FeatureMapDocumentSchema,
  listCardLinks,
  listUsePlaces,
  localizeMap,
  queryFeatureMap,
  toReaderDocument,
  validateFlows,
  type FeatureMapDocument,
  type Flow,
  type FlowUse,
} from '../src/index.js'

const signUp: Flow = {
  id: 'sign-up',
  title: 'Sign up',
  cards: [
    { id: 'terms', title: 'Terms', note: 'secret plan', conditions: { why: 'secret reason' }, agent: { codeRefs: ['src/secret.ts'] } },
    { id: 'phone', title: 'Phone' },
    { id: 'welcome', title: 'Welcome' },
  ],
  edges: [
    { from: 'terms', to: 'phone' },
    { from: 'phone', to: 'welcome' },
  ],
}

function orderWith(use: Partial<FlowUse> = {}): Flow {
  return {
    id: 'order',
    title: 'Order',
    cards: [
      { id: 'cart', title: 'Cart' },
      { id: 'pay', title: 'Pay' },
    ],
    uses: [{ id: 'join', flow: 'sign-up', subtitle: 'Guests only', ...use }],
    edges: [
      { from: 'cart', to: 'join', label: 'Guest' },
      { from: 'join', to: 'pay', label: 'Joined' },
    ],
  }
}

function mapOf(flows: Flow[], locales?: unknown): FeatureMapDocument {
  return FeatureMapDocumentSchema.parse({
    schemaVersion: '1.0',
    meta: { name: 'Shop', lang: 'en', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
    flows,
    ...(locales ? { locales } : {}),
  }) as FeatureMapDocument
}

const problemsOf = (...flows: Flow[]) => validateFlows(flows, null).map(({ path, message }) => `${path}: ${message}`)

describe('validating a reused flow', () => {
  it('accepts lines to and from its place', () => {
    expect(problemsOf(orderWith(), signUp)).toEqual([])
  })

  it.each([
    ['a flow that does not exist', { flow: 'gone' }, 'flows[0].uses[0].flow: flow "gone" does not exist'],
    ['its own flow', { flow: 'order' }, 'flows[0].uses[0].flow: flow "order" cannot use itself'],
    ['an entry card of another flow', { enter: 'cart' }, 'flows[0].uses[0].enter: card "cart" does not exist in flow "sign-up"'],
    ['an exit card that does not exist', { exit: 'gone' }, 'flows[0].uses[0].exit: card "gone" does not exist in flow "sign-up"'],
  ])('refuses %s', (_name, use, problem) => {
    expect(problemsOf(orderWith(use), signUp)).toEqual([problem])
  })

  it('refuses an id that a card or another place already has', () => {
    const order = orderWith()
    const twice = { ...order, uses: [...order.uses!, { id: 'join', flow: 'sign-up' }, { id: 'cart', flow: 'sign-up' }] }
    expect(problemsOf(twice, signUp)).toEqual([
      'flows[0].uses: duplicate id "join" in uses',
      'flows[0].uses[2].id: "cart" is already the id of a card in this flow',
    ])
  })

  it('allows two flows that use each other', () => {
    expect(problemsOf(orderWith(), { ...signUp, uses: [{ id: 'back', flow: 'order' }] })).toEqual([])
  })
})

describe('the lines between cards through a reused flow', () => {
  const linksOf = (...flows: Flow[]) => listCardLinks(flows).filter(({ flowId }) => flowId === 'order').map(({ from, to }) => `${from}->${to}`)

  it('enter at the first card and leave from the last one', () => {
    expect(linksOf(orderWith(), signUp)).toEqual(['cart->terms', 'welcome->pay'])
  })

  it('enter at the card after a reused flow that the source flow begins with', () => {
    const source: Flow = {
      ...signUp,
      cards: [{ id: 'done', title: 'Done' }, { id: 'form', title: 'Form' }],
      uses: [{ id: 'prove', flow: 'identity' }],
      edges: [{ from: 'prove', to: 'form' }, { from: 'form', to: 'done' }],
    }

    expect(linksOf(orderWith(), source)).toEqual(['cart->form', 'done->pay'])
  })

  it('enter at the starts of the source flow', () => {
    expect(linksOf(orderWith(), { ...signUp, starts: ['phone'] })).toContain('cart->phone')
  })

  it('follow the entry and exit cards of the place', () => {
    expect(linksOf(orderWith({ enter: 'phone', exit: 'terms' }), signUp)).toEqual(['cart->phone', 'terms->pay'])
  })

  it('do not guess where a flow with two last cards is left', () => {
    expect(linksOf(orderWith(), { ...signUp, edges: [{ from: 'terms', to: 'phone' }, { from: 'terms', to: 'welcome' }] })).toEqual(['cart->terms'])
  })

  it('end when two flows use each other', () => {
    const back = { ...signUp, uses: [{ id: 'back', flow: 'order' }], edges: [...signUp.edges, { from: 'terms', to: 'back' }] }
    expect(listCardLinks([orderWith(), back])).toHaveLength(5)
  })
})

describe('comparing versions of a reused flow', () => {
  const renamed = { ...signUp, cards: signUp.cards.map((card) => (card.id === 'terms' ? { ...card, title: 'Agreement' } : card)) }

  it('counts an edited original card once', () => {
    const { summary } = diffFeatureMaps({ flows: [orderWith(), signUp] }, { flows: [orderWith(), renamed] })
    expect(summary.cards).toEqual({ added: 0, removed: 0, changed: 1 })
  })

  it('leaves the flow that reuses the card unchanged', () => {
    const { flows } = diffFeatureMaps({ flows: [orderWith(), signUp] }, { flows: [orderWith(), renamed] })
    expect(flows.map(({ id }) => id)).toEqual(['sign-up'])
  })

  it('reports an added, edited and removed place', () => {
    const { uses: _uses, ...without } = orderWith()
    const typeOf = (before: Flow, after: Flow) => diffFeatureMaps({ flows: [before] }, { flows: [after] }).flows[0]?.uses?.map(({ type }) => type)
    expect(typeOf(without, orderWith())).toEqual(['added'])
    expect(typeOf(orderWith(), orderWith({ subtitle: 'New guests' }))).toEqual(['changed'])
    expect(typeOf(orderWith(), without)).toEqual(['removed'])
  })

  it('adds nothing to the result of maps without reused flows', () => {
    expect(diffFeatureMaps({ flows: [signUp] }, { flows: [renamed] }).summary).not.toHaveProperty('uses')
  })
})

describe('translating a reused flow', () => {
  const locales = {
    ko: { flows: { order: { uses: { join: { subtitle: '비회원만' } }, edges: { cart: { join: { Guest: '비회원' } } } } }, cards: { terms: { title: '약관' } } },
  }
  const { document } = localizeMap(mapOf([orderWith(), signUp], locales), 'ko')

  it('translates the description of the place and the new line', () => {
    expect(document.flows[0]?.uses?.[0]?.subtitle).toBe('비회원만')
    expect(document.flows[0]?.edges[0]?.label).toBe('비회원')
  })

  it('translates the original card once for every place', () => {
    expect(document.flows[1]?.cards[0]?.title).toBe('약관')
  })
})

describe('a reused flow for readers', () => {
  it('keeps the place without the hidden fields of the original', () => {
    const shown = toReaderDocument(mapOf([orderWith({ enter: 'terms' }), signUp]))
    expect(shown.flows[0]?.uses).toEqual([{ id: 'join', flow: 'sign-up', subtitle: 'Guests only', enter: 'terms' }])
    expect(JSON.stringify(shown)).not.toContain('secret')
  })
})

describe('asking about a reused flow', () => {
  const map = mapOf([orderWith(), signUp])

  it('names the source flow and the cards where the line goes in and out', () => {
    const { matches } = queryFeatureMap(map, { flow: 'order' })
    expect(matches.map(({ id }) => id)).toEqual(['cart', 'pay'])
    expect(matches[0]?.to).toEqual([{ card: 'terms', flow: 'sign-up', use: 'join', label: 'Guest' }])
    expect(matches[1]?.from).toEqual([{ card: 'welcome', flow: 'sign-up', use: 'join', label: 'Joined' }])
  })

  it('says where the source flow is used', () => {
    expect(queryFeatureMap(map, { flow: 'sign-up' }).matches[0]?.usedIn).toEqual([{ flow: 'order', use: 'join' }])
    expect(listUsePlaces(map.flows, 'sign-up').map(({ flow, use }) => `${flow.id}/${use.id}`)).toEqual(['order/join'])
  })

  it('counts each card once', () => {
    expect(queryFeatureMap(map).total).toBe(5)
  })
})
