// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { Card, FeatureMapDocument, Flow, FlowUse } from '@featuremap/schema/browser'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import type { ViewerLinkState } from '../src/model/deep-link'
import { installBrowserShims } from './browser-shims'

const card = (id: string, title: string, col: number, extra: Partial<Card> = {}): Card => ({ id, title, position: { col, row: 0 }, ...extra })

const SIGN_UP: Flow = {
  id: 'sign-up',
  title: 'Sign up',
  cards: [
    card('terms', 'Terms', 0, { note: 'hidden plan', conditions: { who: ['guest'] } }),
    card('welcome', 'Welcome', 1, { conditions: { who: ['guest'] } }),
  ],
  edges: [{ from: 'terms', to: 'welcome' }],
}
const JOIN: FlowUse = { id: 'join', flow: 'sign-up', subtitle: 'Guests only', position: { col: 0, row: 1 } }
const ORDER: Flow = {
  id: 'order',
  title: 'Order',
  cards: [card('cart', 'Cart', 0), card('pay', 'Pay', 1)],
  uses: [JOIN, { id: 'join-late', flow: 'sign-up', position: { col: 1, row: 1 } }],
  edges: [
    { from: 'cart', to: 'join', label: 'Guest' },
    { from: 'join', to: 'pay', label: 'Joined' },
  ],
}
const REVIEW: Flow = {
  id: 'review',
  title: 'Review',
  cards: [card('write', 'Write', 0)],
  uses: [{ id: 'join', flow: 'sign-up' }],
  edges: [{ from: 'write', to: 'join' }],
}

const META: FeatureMapDocument['meta'] = {
  name: 'Shop',
  lang: 'en',
  frame: 'desktop',
  currentVersion: '2.0.0',
  columns: [{ key: 'web', label: 'Web', kind: 'web' }],
  audiences: { guest: { label: 'Guest', tone: 'neutral' }, member: { label: 'Member', tone: 'sky' } },
  staleAfterDays: 30,
}

const mapOf = (flows: Flow[], earlier: Flow[] = flows): FeatureMapDocument => ({
  schemaVersion: '1.0',
  meta: META,
  versions: [{ version: '1.0.0', snapshot: { version: '1.0.0', flows: earlier } }, { version: '2.0.0' }] as FeatureMapDocument['versions'],
  flows,
})

const MAP = mapOf([ORDER, SIGN_UP, REVIEW])
const withTerms = (title: string): Flow => ({ ...SIGN_UP, cards: SIGN_UP.cards.map((own) => (own.id === 'terms' ? { ...own, title } : own)) })

function show(props: Partial<FeatureMapViewerProps> = {}) {
  let link: ViewerLinkState | null = null
  const view = render(<FeatureMapViewer document={MAP} language="en" onLinkStateChange={(state) => (link = state)} {...props} />)
  return { ...view, link: () => link }
}

const VIEWS = ['canvas', 'list'] as const
const places = () => [...document.querySelectorAll<HTMLElement>('[data-reused-flow]')]
const smallCard = (place: HTMLElement | undefined, id: string) => place!.querySelector<HTMLElement>(`[data-reused-card="${id}"]`)!
const titlesAtPlaces = (id: string) => places().map((place) => /Agreement|Terms/.exec(smallCard(place, id).textContent?.trim() ?? '')?.[0])
const currentSmallCards = () => [...document.querySelectorAll('[data-reused-card][aria-current="true"]')]

beforeAll(() => {
  installBrowserShims()
  Element.prototype.scrollIntoView = () => undefined
})
beforeEach(() => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe.each(VIEWS)('a reused flow in the %s', (defaultView) => {
  it('shows a mark, the source name and the original cards at every place', () => {
    show({ defaultView })
    expect(places()).toHaveLength(3)
    for (const place of places()) {
      expect(place).toHaveTextContent(/^Reused.*Sign up/)
      expect(place).toHaveTextContent(/Terms.*Welcome/)
    }
  })

  it('changes at every place when the title of the original card is edited', () => {
    const { rerender } = show({ defaultView })
    rerender(<FeatureMapViewer document={mapOf([ORDER, withTerms('Agreement'), REVIEW])} language="en" defaultView={defaultView} />)
    expect(titlesAtPlaces('terms')).toEqual(['Agreement', 'Agreement', 'Agreement'])
  })

  it('opens the details of the original card and marks only the pressed place', () => {
    const { link } = show({ defaultView })
    fireEvent.click(smallCard(places()[1], 'terms'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Sign up')
    expect(link()).toMatchObject({ cardId: 'terms', usedAt: { flowId: 'order', useId: 'join-late' } })
    expect(currentSmallCards()).toEqual([smallCard(places()[1], 'terms')])
  })

  it('goes to the source flow from the name on the place', () => {
    const { link } = show({ defaultView, defaultFlowId: 'review' })
    fireEvent.click(screen.getByRole('button', { name: 'Open the original flow Sign up' }))
    expect(link()?.flowId).toBe('sign-up')
  })

  it('lists on the source flow each flow that uses it once, and goes there', async () => {
    const { link } = show({ defaultView, defaultFlowId: 'sign-up' })
    fireEvent.click(screen.getByRole('button', { name: /^Used in\s*2$/ }))
    expect((await screen.findAllByRole('menuitem')).map(({ textContent }) => textContent)).toEqual(['Order', 'Review'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Review' }))
    expect(link()?.flowId).toBe('review')
  })

  it('names the only flow that uses the source right on the button', () => {
    show({ defaultView, defaultFlowId: 'sign-up', document: mapOf([SIGN_UP, REVIEW]) })
    expect(screen.getByRole('button', { name: /^Used in\s*Review$/ })).toBeVisible()
  })

  it('does not open two flows that use each other further than one place', () => {
    const back: Flow = { ...SIGN_UP, uses: [{ id: 'back', flow: 'review' }], edges: [...SIGN_UP.edges, { from: 'welcome', to: 'back' }] }
    show({ defaultView, defaultFlowId: 'review', document: mapOf([back, REVIEW]) })
    const [place] = places()
    expect(places()).toHaveLength(1)
    expect(place!.querySelector('[data-nested-use="back"]')).toHaveTextContent('Review')
    expect(place!.querySelector('[data-reused-card="write"]')).toBeNull()
  })

  it('picks the original card for a storyline and numbers it at every place', () => {
    show({ defaultView })
    fireEvent.click(screen.getByRole('button', { name: /storyline/i }))
    fireEvent.click(smallCard(places()[0], 'welcome'))
    expect(places().map((place) => smallCard(place, 'welcome').querySelector('[data-story-number]')?.getAttribute('data-story-number'))).toEqual(['1', '1', '1'])
  })

  it('keeps a place only while a card of the source passes the filter', () => {
    show({ defaultView })
    fireEvent.click(screen.getByRole('button', { name: 'Guest' }))
    expect(places()).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Member' }))
    expect(places()).toHaveLength(0)
  })
})

describe('counting cards', () => {
  it('counts the original cards only', () => {
    show()
    expect(screen.getByRole('slider', { name: 'Cards' })).toHaveAttribute('aria-valuemax', '5')
  })

  it('finds a reused card once in the search and leads to the original', () => {
    const { link } = show({ defaultCommandPaletteOpen: true, defaultFlowId: 'order' })
    const found = within(screen.getByRole('dialog')).getAllByText('Terms')
    expect(found).toHaveLength(1)
    fireEvent.click(found[0]!)
    expect(link()).toMatchObject({ flowId: 'sign-up', cardId: 'terms' })
    expect(link()?.usedAt).toBeUndefined()
  })
})

describe('the arrow keys', () => {
  it.each(['ArrowRight', 'ArrowLeft'])('go on from the pressed place to a card beside it with %s', (key) => {
    const { link } = show()
    fireEvent.click(smallCard(places()[2], 'terms'))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.keyDown(document.body, { key })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(document.querySelector('[data-canvas-node][aria-current="true"], [data-canvas-node][data-current]')).toHaveTextContent('Write')
    expect(link()?.usedAt).toBeUndefined()
  })
})

describe('a link to a card at a place', () => {
  const at = { defaultFlowId: 'order', defaultSelectedCardId: 'terms', defaultUsedInFlowId: 'order' }

  it.each(VIEWS)('opens the same place again in the %s', (defaultView) => {
    const { link } = show({ ...at, defaultView, defaultUseId: 'join-late' })
    expect(currentSmallCards()).toEqual([smallCard(places()[1], 'terms')])
    expect(link()).toMatchObject({ flowId: 'order', cardId: 'terms', usedAt: { flowId: 'order', useId: 'join-late' } })
  })

  it('opens the original card when the place is gone', () => {
    const { link } = show({ ...at, defaultUseId: 'gone' })
    expect(screen.getByRole('dialog')).toHaveTextContent('Terms')
    expect(link()?.usedAt).toBeUndefined()
  })
})

describe('comparing versions of a reused flow', () => {
  const edited = mapOf([ORDER, withTerms('Agreement'), REVIEW], [ORDER, SIGN_UP, REVIEW])
  const comparing = { document: edited, defaultDiffEnabled: true, defaultBaseVersion: '1.0.0' }

  it('counts the edited original once and marks it at every place', () => {
    show(comparing)
    expect(screen.getByText('Changed (1)')).toBeInTheDocument()
    expect(places().map((place) => place.querySelectorAll('[data-change-mark="changed"]').length)).toEqual([1, 1, 1])
  })

  it('shows the original of the earlier version', () => {
    show({ document: edited, defaultTargetVersion: '1.0.0' })
    expect(titlesAtPlaces('terms')).toEqual(['Terms', 'Terms', 'Terms'])
  })

  it.each(VIEWS)('says in the name of a small card that it changed, in the %s', (defaultView) => {
    show({ ...comparing, defaultView })
    expect(within(places()[0]!).getByRole('button', { name: /Agreement.*Changed/ })).toBe(smallCard(places()[0], 'terms'))
  })

  it('opens a link to a card at a place that only the earlier version has', () => {
    const without = { ...REVIEW, uses: [], edges: [] }
    const { link } = show({
      document: mapOf([SIGN_UP, without], [SIGN_UP, REVIEW]),
      defaultTargetVersion: '1.0.0',
      defaultSelectedCardId: 'terms',
      defaultUsedInFlowId: 'review',
      defaultUseId: 'join',
    })
    expect(currentSmallCards()).toHaveLength(1)
    expect(link()?.usedAt).toEqual({ flowId: 'review', useId: 'join' })
  })

  it.each(VIEWS)('still shows a removed place in the %s', (defaultView) => {
    const without = { ...REVIEW, uses: [], edges: [] }
    show({ document: mapOf([SIGN_UP, without], [SIGN_UP, REVIEW]), defaultDiffEnabled: true, defaultBaseVersion: '1.0.0', defaultView })
    expect(places()).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Used in/ })).toBeNull()
  })
})

describe('a reused flow for readers', () => {
  it.each(VIEWS)('opens the original card without its hidden fields in the %s', (defaultView) => {
    const { link } = show({ isReader: true, defaultView, defaultFlowId: 'order' })
    fireEvent.click(smallCard(places()[0], 'terms'))
    expect(link()).toMatchObject({ flowId: 'order', cardId: 'terms', usedAt: { flowId: 'order', useId: 'join' } })
    expect(document.body).not.toHaveTextContent('hidden plan')
  })

  it('comes back to the flow it came from when a reader only follows Next', () => {
    const { link } = show({ isReader: true, defaultFlowId: 'order', defaultSelectedCardId: 'cart' })
    const goOn = (title: RegExp) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: title }))

    goOn(/Terms/)
    goOn(/Welcome/)
    expect(link()).toMatchObject({ flowId: 'order', cardId: 'welcome', usedAt: { flowId: 'order', useId: 'join' } })

    goOn(/Pay/)
    expect(link()).toMatchObject({ flowId: 'order', cardId: 'pay' })
    expect(link()).not.toHaveProperty('usedAt')
  })

  it('offers the card after the place as the next screen', () => {
    show({ isReader: true, defaultFlowId: 'order', defaultSelectedCardId: 'welcome', defaultUsedInFlowId: 'order', defaultUseId: 'join' })
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /Joined/ })).toHaveTextContent('Pay')
  })

  it.each(VIEWS)('goes to the source flow and back in the %s', (defaultView) => {
    const { link } = show({ isReader: true, defaultView, defaultFlowId: 'review', document: mapOf([SIGN_UP, REVIEW]) })
    fireEvent.click(screen.getByRole('button', { name: 'Open the original flow Sign up' }))
    expect(link()?.flowId).toBe('sign-up')
    fireEvent.click(screen.getByRole('button', { name: /^Used in\s*Review$/ }))
    expect(link()?.flowId).toBe('review')
  })
})
