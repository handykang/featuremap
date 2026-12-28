// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import type { FeatureMapDocument } from '@featuremap/schema/browser'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { toViewerDefaults, type ViewerLinkState } from '../src/model/deep-link'
import { installBrowserShims } from './browser-shims'

const STORY = 'first-order'
const writeText = vi.fn<(text: string) => Promise<void>>()

let doc: FeatureMapDocument
let link: ViewerLinkState | null = null

beforeAll(async () => {
  installBrowserShims()
  Element.prototype.scrollIntoView ??= () => {}
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  doc = await loadFeatureMap(path.resolve(process.cwd(), 'tools/viewer-map/sample/featuremap.json'))
})
beforeEach(() => {
  link = null
  writeText.mockReset().mockResolvedValue()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function withoutStories(): FeatureMapDocument {
  const { stories: _, ...rest } = doc
  return rest
}

const show = (props: Partial<FeatureMapViewerProps> = {}) =>
  render(<FeatureMapViewer document={doc} resolveImageUrl={(file) => file} onLinkStateChange={(state) => (link = state)} {...props} />)
const cards = () => [...document.querySelectorAll<HTMLElement>('[data-canvas-node], [data-slot="card"][role="button"]')]
const titles = () => cards().map((card) => ['상품 목록', '상품 상세', '장바구니', '결제', '주문 완료'].find((title) => within(card).queryByText(title)))
const FIRST_ORDER = ['상품 목록', '상품 상세', '상품 목록', '장바구니', '결제', '주문 완료']
const sidebar = () => within(screen.getByRole('complementary'))
const openStory = (name: RegExp) => {
  fireEvent.click(sidebar().getByRole('tab', { name: '스토리라인' }))
  fireEvent.click(sidebar().getByRole('button', { name }))
}

describe('a map without saved storylines', () => {
  it.each(['canvas', 'list'] as const)('has no tabs, menu section or step numbers: %s', (defaultView) => {
    show({ document: withoutStories(), defaultView })

    expect(sidebar().queryByRole('tab')).not.toBeInTheDocument()
    expect(sidebar().getByText('흐름')).toBeInTheDocument()
    expect(document.querySelector('[data-step-number]')).toBeNull()
    expect(screen.queryByRole('button', { name: '스토리라인 미리보기' })).not.toBeInTheDocument()
  })

  it('has no flow menu above the reader list', () => {
    show({ document: withoutStories(), isReader: true, defaultView: 'list' })

    expect(screen.queryByRole('button', { name: /^위치/ })).not.toBeInTheDocument()
  })
})

describe('a saved storyline', () => {
  it.each(['canvas', 'list'] as const)('shows its cards in order, also a card that comes twice: %s', (defaultView) => {
    show({ defaultView })

    openStory(/첫 주문/)

    expect(titles()).toEqual(FIRST_ORDER)
    expect([...document.querySelectorAll('[data-step-number]')].map((mark) => mark.getAttribute('data-step-number'))).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(link).toMatchObject({ storylineId: STORY, flowId: 'all' })
  })

  it('shows the same card in another storyline', () => {
    show({ defaultStorylineId: STORY })

    fireEvent.click(sidebar().getByRole('button', { name: /다시 주문/ }))

    expect(link?.storylineId).toBe('order-again')
    expect(titles().slice(1)).toEqual(['장바구니', '결제'])
  })

  it('opens the details of the original card and keeps the step in the link', () => {
    show({ defaultStorylineId: STORY })

    fireEvent.click(cards()[2]!)

    expect(link).toMatchObject({ cardId: 'product-list', storylineId: STORY, storylineStep: 3 })
    expect(screen.getByRole('dialog')).toHaveTextContent('둘러보기')
    expect(cards()[2]).toHaveAttribute('aria-current', 'true')
    expect(cards()[0]).not.toHaveAttribute('aria-current')
  })

  it('stays on the second place of a card when the host feeds the link back in', () => {
    function Host() {
      const [state, setState] = useState<ViewerLinkState | null>(null)
      return (
        <FeatureMapViewer
          document={doc}
          defaultStorylineId={STORY}
          {...(state && toViewerDefaults(state))}
          onLinkStateChange={(next) => {
            link = next
            setState(next)
          }}
        />
      )
    }
    render(<Host />)

    fireEvent.click(cards()[2]!)

    expect(link).toMatchObject({ cardId: 'product-list', storylineStep: 3 })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('picks the original card for a new storyline and marks both of its places', () => {
    show({ defaultStorylineId: STORY })
    fireEvent.click(screen.getByRole('button', { name: '스토리라인' }))

    fireEvent.click(cards()[2]!)

    expect(link?.story).toEqual(['product-list'])
    expect(cards().map((card) => card.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true', 'false', 'false', 'false'])
  })

  it('goes back to the whole map from the menu of the canvas', async () => {
    show({ defaultStorylineId: STORY })

    fireEvent.click(screen.getByRole('button', { name: /^위치/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitemradio', { name: /전체 흐름/ }))
    })

    expect(link?.storylineId).toBeUndefined()
    expect(cards()).toHaveLength(9)
  })

  it('opens in the preview with its title and every step', async () => {
    show({ defaultStorylineId: STORY, buildShareUrl: () => 'https://example.com/' })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '스토리라인 미리보기' }))
    })

    const preview = screen.getByRole('dialog', { name: '스토리라인 미리보기' })
    expect(within(preview).getByRole('heading', { name: '첫 주문' })).toBeInTheDocument()
    expect(within(preview).getByRole('img').getAttribute('aria-label')).toBe(
      '1. 상품 목록 (상품 누르기) → 2. 상품 상세 → 3. 상품 목록 → 4. 장바구니 (주문하기) → 5. 결제 (결제 성공) → 6. 주문 완료',
    )
    expect(link?.isStorylineOpen).toBe(true)
    expect(link?.isStoryOpen).toBeUndefined()
  })
})

describe('an earlier version', () => {
  function withEarlierVersion(): FeatureMapDocument {
    const flows = doc.flows.map((flow) => ({
      ...flow,
      cards: flow.cards.filter(({ id }) => id !== 'order-done').map((card) => (card.id === 'product-list' ? { ...card, title: '상품' } : card)),
      edges: flow.edges.filter(({ to }) => to !== 'order-done'),
    }))
    return { ...doc, versions: [{ version: '0.9.0', snapshot: { flows } }, ...doc.versions] }
  }

  it('hides a storyline whose card it does not have and shows the whole map instead', () => {
    show({ document: withEarlierVersion(), defaultStorylineId: STORY, defaultTargetVersion: '0.9.0' })

    expect(cards()).toHaveLength(8)
    expect(link?.storylineId).toBeUndefined()
    fireEvent.click(sidebar().getByRole('tab', { name: '스토리라인' }))
    expect(sidebar().queryByRole('button', { name: /첫 주문/ })).not.toBeInTheDocument()
    expect(sidebar().getByRole('button', { name: /다시 주문/ })).toBeInTheDocument()
  })

  it('marks what changed on both places of a card and compares the original card', () => {
    show({ document: withEarlierVersion(), defaultStorylineId: STORY, defaultBaseVersion: '0.9.0', defaultDiffEnabled: true })

    expect(cards().map((card) => within(card).queryByText(/^(변경|추가)$/)?.textContent)).toEqual(['변경', undefined, '변경', undefined, undefined, '추가'])
    fireEvent.click(cards()[2]!)
    expect(screen.getByRole('dialog')).toHaveTextContent('전후 비교')
  })
})

describe('saving a picked storyline in the map', () => {
  it('copies the picks as JSON and says so', async () => {
    show({ defaultStory: ['cart', 'payment'] })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '지도에 저장할 JSON 복사' }))
    })

    expect(JSON.parse(writeText.mock.calls[0]![0])).toEqual({
      id: 'cart-to-payment',
      title: '장바구니 → 결제',
      steps: [{ card: 'cart' }, { card: 'payment' }],
    })
    expect(screen.getByRole('button', { name: '복사됨' })).toBeInTheDocument()
  })
})

describe('reader mode', () => {
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const position = () => screen.getByTestId('reader-position').textContent
  const cardTitle = () => within(screen.getByRole('dialog')).getByRole('heading', { level: 2 }).textContent

  it.each(['canvas', 'list'] as const)('chooses a storyline from the flow menu: %s', async (defaultView) => {
    show({ isReader: true, defaultView })

    fireEvent.click(screen.getByRole('button', { name: /^위치/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitemradio', { name: /첫 주문/ }))
    })

    expect(link).toMatchObject({ storylineId: STORY })
    expect(document.querySelectorAll('[data-step-number]')).toHaveLength(6)
  })

  it('goes through the steps in order, also twice through the same card', () => {
    show({ isReader: true, defaultStorylineId: STORY })
    click('순서대로 보기')

    const seen = [cardTitle()]
    while (screen.queryByRole('button', { name: '다음' })) {
      click('다음')
      seen.push(cardTitle())
    }

    expect(seen).toEqual(FIRST_ORDER)
    expect(position()).toBe('6 / 6')
  })

  it('opens the step of the link and reports the original card', () => {
    show({ isReader: true, defaultStorylineId: STORY, defaultSelectedCardId: 'product-list', defaultStorylineStep: 3 })

    expect(position()).toBe('3 / 6')
    expect(link).toMatchObject({ cardId: 'product-list', storylineId: STORY, storylineStep: 3 })
    expect(within(screen.getByRole('dialog')).getByRole('tab', { name: '휴대폰' })).toHaveAttribute('aria-selected', 'true')
  })

  it('offers as the next screen only a step the map connects', () => {
    show({ isReader: true, defaultStorylineId: STORY, defaultSelectedCardId: 'product-list' })
    expect(screen.getByRole('dialog')).toHaveTextContent('여기서 갈 수 있는 화면')

    click('다음')

    expect(screen.getByRole('dialog')).not.toHaveTextContent('여기서 갈 수 있는 화면')
  })

  it('shows the card of the link when the storyline does not have it', () => {
    show({ isReader: true, defaultStorylineId: 'order-again', defaultSelectedCardId: 'receipt' })

    expect(cardTitle()).toBe('영수증')
    expect(link?.storylineId).toBeUndefined()
  })
})
