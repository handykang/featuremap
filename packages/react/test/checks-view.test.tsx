// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import type { FeatureMapDocument, ShownCheck, ShownChecks } from '@featuremap/schema/browser'
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { computeCanvasLayout } from '../src/model/canvas-layout'
import { countCheckMarks, listProblemCards } from '../src/model/checks'
import { installBrowserShims } from './browser-shims'

const makeCheck = (overrides: Partial<ShownCheck> = {}): ShownCheck => ({
  id: 'pay',
  version: 1,
  to: 'order-done',
  action: '결제하기를 누른다',
  expected: '주문 번호가 보인다',
  verdict: 'passed',
  ranAt: '2026-01-02T09:00:00Z',
  actual: '주문 번호가 나왔다',
  freshness: { status: 'fresh' },
  ...overrides,
})
const notRun = (overrides: Partial<ShownCheck> = {}) =>
  makeCheck({ id: 'back', verdict: 'unverified', ranAt: undefined, actual: undefined, freshness: undefined, ...overrides })

const CHECKS: ShownChecks = {
  'product-list': [makeCheck({ id: 'open', to: 'product-detail' })],
  cart: [makeCheck({ id: 'order', freshness: { status: 'stale', files: ['src/pay.ts'], fileCount: 3 } })],
  payment: [
    makeCheck({ verdict: 'blocked', reason: '연습용 카드가 없음' }),
    notRun({
      version: 2,
      earlierRun: { scenarioVersion: 1, result: 'failed', ranAt: '2026-01-01T09:00:00Z', to: 'cart', action: '예전 동작', expected: '예전 기대', actual: '예전 결과' },
    }),
  ],
  'order-done': [makeCheck({ id: 'shop', freshness: { status: 'unknown', reason: 'no-code-refs', cards: ['receipt'] } })],
}

let doc: FeatureMapDocument

beforeAll(async () => {
  installBrowserShims()
  doc = await loadFeatureMap(path.resolve(process.cwd(), 'tools/viewer-map/sample/featuremap.json'))
})
beforeEach(() => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const show = (props: Partial<FeatureMapViewerProps> = {}) => render(<FeatureMapViewer document={doc} checks={CHECKS} {...props} />)
const cards = () => [...document.querySelectorAll<HTMLElement>('[data-canvas-node], [data-slot="card"][role="button"]')]
const cardOf = (title: string) => cards().find((card) => within(card).queryByText(title))!
const problemsOnly = () => screen.getByRole('button', { name: /문제 있는 화면만|Problems only/ })
const shownTitles = () => ['상품 목록', '장바구니', '결제', '주문 완료'].filter((title) => cardOf(title))

describe('countCheckMarks', () => {
  it('counts a stale pass as passed and as stale', () => {
    expect(countCheckMarks([makeCheck({ freshness: { status: 'stale', files: [], fileCount: 1 } })])).toEqual([
      { mark: 'stale', count: 1 },
      { mark: 'passed', count: 1 },
    ])
  })
})

describe('listProblemCards', () => {
  it('takes a card named like an object method for a card without scenarios', () => {
    const flow = { id: 'main', title: 'Main', cards: [{ id: 'constructor', title: 'Constructor' }], edges: [] }

    expect(listProblemCards({}, [flow])).toEqual(new Set())
  })

  it.each<[string, ShownCheck[], boolean]>([
    ['failed', [makeCheck({ verdict: 'failed' })], true],
    ['blocked', [makeCheck({ verdict: 'blocked' })], true],
    ['without a run', [notRun()], true],
    ['stale', CHECKS.cart!, true],
    ['passed', [makeCheck()], false],
    ['passed and unsure', CHECKS['order-done']!, false],
    ['without scenarios', [], false],
  ])('decides about a card that is %s', (_name, checks, isProblem) => {
    expect(listProblemCards({ cart: checks }, doc.flows).has('cart')).toBe(isProblem)
  })
})

describe('the viewer without checks', () => {
  it.each(['canvas', 'list'] as const)('shows nothing about them: %s', (defaultView) => {
    show({ checks: undefined, defaultView, defaultSelectedCardId: 'payment' })

    expect(document.querySelector('[data-check-mark]')).toBeNull()
    expect(screen.queryByText('해 본 동작')).not.toBeInTheDocument()
    expect(screen.queryByText('적어 둔 동작 없음')).not.toBeInTheDocument()
  })

  it('keeps the size of the canvas cards', () => {
    show({ checks: undefined })

    expect(cardOf('결제').style.height).toBe(`${computeCanvasLayout(doc.flows, new Map()).nodes[0]!.height}px`)
  })

  it('stays silent on a reader page, also when checks are passed by mistake', () => {
    show({ isReader: true, defaultSelectedCardId: 'payment' })

    expect(document.querySelector('[data-check-mark]')).toBeNull()
    expect(document.body.textContent).not.toContain('연습용 카드가 없음')
  })
})

describe('the viewer with checks', () => {
  it.each(['canvas', 'list'] as const)('names each result in words on the cards: %s', (defaultView) => {
    show({ defaultView })

    expect(cardOf('장바구니')).toHaveTextContent(/낡음1통과1/)
    expect(cardOf('결제')).toHaveTextContent(/막힘1기록 없음1/)
    expect(cardOf('찜한 상품')).toHaveTextContent('적어 둔 동작 없음')
  })

  it.each(['canvas', 'list'] as const)('shows only the cards with a problem: %s', (defaultView) => {
    show({ defaultView })

    fireEvent.click(problemsOnly())

    expect(problemsOnly()).toHaveAttribute('aria-pressed', 'true')
    expect(shownTitles()).toEqual(['장바구니', '결제'])
  })

  it('also filters a saved storyline, whose cards have their own ids', () => {
    show({ defaultStorylineId: 'first-order' })
    fireEvent.click(problemsOnly())

    expect(shownTitles()).toEqual(['장바구니', '결제'])
  })

  it('has nothing to filter when every card is fine', () => {
    show({ checks: { cart: [makeCheck()] } })

    expect(problemsOnly()).toBeDisabled()
  })

  it('shows what was tried, why it was blocked and the earlier result', () => {
    show({ defaultSelectedCardId: 'payment' })
    const panel = within(screen.getByTestId('card-checks'))

    for (const text of ['결제하기를 누른다', '주문 번호가 보인다', '주문 번호가 나왔다', '연습용 카드가 없음']) expect(panel.getAllByText(text)[0]).toBeVisible()
    expect(document.querySelector('time[datetime="2026-01-02T09:00:00Z"]')).toHaveTextContent('2026년 1월 2일')
    const earlier = panel.getByRole('button', { name: /버전 1의 결과.*실패/ })
    expect(earlier).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(earlier)
    expect(earlier).toHaveAttribute('aria-expanded', 'true')
    expect(panel.getByText('예전 결과')).toBeInTheDocument()
  })

  it.each([
    ['cart', ['이 결과 뒤에 코드가 바뀌었습니다. 다시 해 보세요.', 'src/pay.ts', '외 2개']],
    ['order-done', ['연결된 코드가 없는 화면: 영수증']],
    ['product-list', ['그 뒤로 연결된 코드가 바뀌지 않았습니다.']],
  ])('says whether the code changed after the run: %s', (defaultSelectedCardId, texts) => {
    show({ defaultSelectedCardId })

    for (const text of texts) expect(within(screen.getByTestId('card-checks')).getByText(text)).toBeInTheDocument()
  })

  it('speaks English', () => {
    show({ language: 'en', defaultSelectedCardId: 'cart' })

    expect(cardOf('장바구니')).toHaveTextContent('Code changed1Passed1')
    expect(screen.getByText('The code changed after this result, so try it again.')).toBeInTheDocument()
  })

  it('leaves earlier versions alone, because the results are about the current one', () => {
    const earlier = { version: '0.9.0', snapshot: { flows: doc.flows } }
    show({ document: { ...doc, versions: [...doc.versions, earlier] }, defaultTargetVersion: '0.9.0' })

    expect(document.querySelector('[data-check-mark]')).toBeNull()
  })
})
