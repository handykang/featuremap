// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import type { FeatureMapDocument, ShownChecks } from '@featuremap/schema/browser'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { installBrowserShims } from './browser-shims'

const check = { id: 'pay', version: 1, to: 'order-done', action: 'pay', expected: 'done', actual: 'done', ranAt: '2026-01-02T09:00:00Z' }
const CHECKS: ShownChecks = {
  cart: [{ ...check, verdict: 'passed', freshness: { status: 'fresh' } }],
  payment: [
    { ...check, verdict: 'failed', freshness: { status: 'fresh' } },
    { ...check, id: 'late', verdict: 'passed', freshness: { status: 'stale', files: ['a.ts'], fileCount: 1 } },
  ],
}
const LONG_TITLE = '아주 길고 긴 이름을 가진 결제 화면과 할인권 고르기'

let doc: FeatureMapDocument
let width = 1200

beforeAll(async () => {
  installBrowserShims({ isMotionReduced: true })
  doc = await loadFeatureMap(path.resolve(process.cwd(), 'tools/viewer-map/sample/featuremap.json'))
})
beforeEach(() => {
  width = 1200
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const show = (props: Partial<FeatureMapViewerProps> = {}) =>
  render(<FeatureMapViewer document={doc} resolveImageUrl={(image) => image} {...props} />)
const cards = () => [...document.querySelectorAll<HTMLElement>('[data-canvas-node]')]
const cardOf = (title: string) => cards().find((card) => within(card).queryByText(title))!
const world = () => document.querySelector<HTMLElement>('.fm-world')!
const press = (key: string) => fireEvent.keyDown(document.body, { key })
const unlinked = () => cards().filter((card) => card.hasAttribute('data-unlinked'))
const linkedLines = () => document.querySelectorAll('.fm-world path[data-linked]')
const isInSight = ({ style }: HTMLElement) => {
  const [x = NaN, y = NaN, zoom = NaN] = [...world().style.transform.matchAll(/-?[\d.]+(?:e-?\d+)?/g)].map(Number)
  const left = x + parseFloat(style.left) * zoom
  const top = y + parseFloat(style.top) * zoom
  return left >= 0 && top >= 0 && left + parseFloat(style.width) * zoom <= width && top + parseFloat(style.height) * zoom <= 800
}
const installResizeObserver = () => {
  const listeners = new Set<() => void>()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly listener: () => void) {}
      observe() {
        listeners.add(this.listener)
      }
      unobserve() {}
      disconnect() {
        listeners.delete(this.listener)
      }
    },
  )
  return () => listeners.forEach((listener) => listener())
}
const imageBoxOf = (title: string) => cardOf(title).querySelector('[data-card-screen]')!.className

describe('the path of the picked card', () => {
  it('stands out from the keyboard, and Escape clears it', () => {
    show()
    expect(unlinked()).toHaveLength(0)

    for (let step = 0; step < 5; step++) press('ArrowRight')

    expect(cardOf('결제')).toHaveAttribute('aria-current', 'true')
    expect(linkedLines()).toHaveLength(2)
    for (const title of ['장바구니', '결제', '주문 완료']) expect(cardOf(title)).not.toHaveAttribute('data-unlinked')
    expect(cardOf('상품 목록')).toHaveAttribute('data-unlinked')

    press('Escape')
    expect(unlinked()).toHaveLength(0)
    expect(linkedLines()).toHaveLength(0)
  })

  it('leaves the names of the other cards alone for screen readers', () => {
    show()
    const namesOf = () => cards().filter((card) => !card.hasAttribute('aria-current')).map((card) => card.textContent)
    const before = namesOf()

    press('ArrowRight')

    expect(namesOf()).toEqual(before.slice(1))
    expect(document.querySelector('[data-canvas-node][aria-hidden], .fm-world [inert]')).toBeNull()
  })

  it('stays off while cards are picked for a storyline', () => {
    show()
    press('ArrowRight')
    expect(unlinked()).not.toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: '스토리라인' }))

    expect(unlinked()).toHaveLength(0)
  })

  it('moves no card and keeps the size of the picture', () => {
    show({ checks: CHECKS })
    const places = () => cards().map(({ style: { left, top, width: w, height } }) => [left, top, w, height])
    const before = { places: places(), box: imageBoxOf('결제') }

    fireEvent.pointerEnter(cardOf('결제'))
    for (let step = 0; step < 5; step++) press('ArrowRight')

    expect(cardOf('결제').querySelector('[data-card-details]')).toBeInTheDocument()
    expect(places()).toEqual(before.places)
    expect(imageBoxOf('결제')).toBe(before.box)
  })
})

describe('zooming out', () => {
  it('changes the level of the map without touching the cards', () => {
    show()
    const zoomTo = (level: string) => {
      for (let step = 0; step < 40 && world().dataset.zoom !== level; step++) press('-')
      expect(world().dataset.zoom).toBe(level)
    }
    for (let step = 0; step < 12; step++) press('+')
    expect(world().dataset.zoom).toBe('near')
    const before = cardOf('결제').innerHTML

    zoomTo('mid')
    expect(world()).not.toHaveAttribute('data-small')
    zoomTo('far')
    expect(world()).toHaveAttribute('data-small')
    zoomTo('tiny')
    zoomTo('micro')

    expect(cardOf('결제').innerHTML).toBe(before)
  })
})

describe('the start of a flow', () => {
  it('is said in words on the first card of every flow', () => {
    show()
    const tags = [...document.querySelectorAll('[data-start-card]')]

    expect(tags.map((tag) => tag.textContent)).toEqual(['시작', '시작'])
    expect(tags.every((tag) => tag.querySelector('svg') === null)).toBe(true)
    expect(cardOf('상품 목록')).toContainElement(tags[0] as HTMLElement)
  })

  it('gives way to the step numbers of a saved storyline', () => {
    show({ defaultStorylineId: 'first-order' })

    expect(document.querySelector('[data-start-card]')).toBeNull()
    expect(document.querySelectorAll('[data-step-number]').length).toBeGreaterThan(0)
  })
})

describe('checks on a full screen card', () => {
  it('leave no empty room when the map has none', () => {
    show()
    const plain = parseFloat(cardOf('결제').style.height)
    expect(document.querySelector('[data-card-problem], [data-check-mark]')).toBeNull()
    cleanup()

    show({ checks: CHECKS })
    expect(parseFloat(cardOf('결제').style.height)).toBeGreaterThan(plain)
  })

  it('mark the worst problem with its own shape for the small sizes', () => {
    show({ checks: CHECKS })

    expect(cardOf('결제').querySelector('[data-card-problem]')).toHaveAttribute('data-card-problem', 'failed')
    expect(cardOf('장바구니').querySelector('[data-card-problem]')).toBeNull()
  })

  it('stay with the problem filter, the comparison and the picked path together', () => {
    const versions = [{ version: '0.9.0', snapshot: { flows: doc.flows.map((flow) => ({ ...flow, cards: flow.cards.map((card) => ({ ...card, title: `${card.title}!` })) })) } }, { version: '1.0.0' }]
    show({ document: { ...doc, versions }, checks: CHECKS, defaultDiffEnabled: true, defaultBaseVersion: '0.9.0' })
    press('ArrowRight')

    const payment = cardOf('결제')
    expect(payment).toHaveAttribute('data-unlinked')
    expect(payment.querySelector('[data-change-mark="changed"]')).toBeInTheDocument()
    expect(payment.querySelector('[data-card-problem="failed"]')).toBeInTheDocument()
    expect(payment).toHaveTextContent(/실패1낡음1통과1/)
    expect(payment.className).not.toMatch(/opacity-(15|20|30)/)

    fireEvent.click(screen.getByRole('button', { name: /문제 있는 화면만/ }))
    expect(cards()).toHaveLength(1)
    expect(cardOf('결제').querySelector('[data-change-mark]')).toBeInTheDocument()
  })
})

describe('a long title', () => {
  const longDoc = () => ({ ...doc, flows: doc.flows.map((flow) => ({ ...flow, cards: flow.cards.map((card) => (card.id === 'payment' ? { ...card, title: LONG_TITLE } : card)) })) })

  it('is shown whole when the card is hovered or focused', () => {
    show({ document: longDoc() })

    fireEvent.pointerEnter(cardOf(LONG_TITLE))

    expect(screen.getByRole('tooltip')).toHaveTextContent(LONG_TITLE)
  })

  it('is shown whole by the browser on a reader page', () => {
    show({ document: longDoc(), isReader: true })

    expect(cardOf(LONG_TITLE).querySelector('[data-card-title]')).toHaveAttribute('title', LONG_TITLE)
  })
})

describe('the names of small cards', () => {
  it('keep every word for screen readers when the map is zoomed out', () => {
    const versions = [{ version: '0.9.0', snapshot: { flows: doc.flows.map((flow) => ({ ...flow, cards: flow.cards.map((card) => ({ ...card, title: `${card.title}!` })) })) } }, { version: '1.0.0' }]
    show({ document: { ...doc, versions }, checks: CHECKS, defaultDiffEnabled: true, defaultBaseVersion: '0.9.0' })
    press('ArrowRight')

    const dropped = cards().flatMap((card) =>
      [...card.querySelectorAll('[class*="world:hidden"]')].filter((part) => !part.closest('[aria-hidden]') && part.textContent),
    )

    expect(dropped.map((part) => part.textContent)).toEqual([])
  })
})

describe('the direction of the map', () => {
  const isBelow = () => parseFloat(cardOf('결제').style.top) > parseFloat(cardOf('장바구니').style.top)

  it('goes down on a narrow stage and sideways on a wide one', () => {
    width = 390
    show()
    expect(isBelow()).toBe(true)
    cleanup()

    width = 1200
    show()
    expect(isBelow()).toBe(false)
  })

  it('keeps the picked card in sight when the stage gets narrow or wide', () => {
    const resize = installResizeObserver()
    show()
    for (let step = 0; step < 5; step++) press('ArrowRight')

    for (const next of [390, 1200]) {
      width = next
      act(() => resize())

      expect(isBelow()).toBe(next === 390)
      expect(isInSight(cardOf('결제'))).toBe(true)
    }
  })
})

it('shows the whole picture, and only the top of a very long page', () => {
  show()
  const picture = cardOf('결제').querySelector<HTMLImageElement>('[data-card-screen]')!
  expect(picture).toHaveClass('object-contain')
  vi.spyOn(picture, 'naturalWidth', 'get').mockReturnValue(100)
  vi.spyOn(picture, 'naturalHeight', 'get').mockReturnValue(900)

  fireEvent.load(picture)

  expect(picture).toHaveClass('object-cover')
})
