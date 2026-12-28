// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { Card, FeatureMapDocument } from '@featuremap/schema/browser'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { toViewerDefaults, type ViewerLinkState } from '../src/model/deep-link'
import { installBrowserShims } from './browser-shims'

const SHOT = { environment: 'staging', build: '2.0.0-rc1', capturedAt: '2026-01-02', verification: 'verified' } as const

const CARDS: Card[] = [
  { id: 'both', title: 'Both', views: { web: { image: 'both-web.png', shot: SHOT }, phone: { image: 'both-phone.png' } } },
  { id: 'only-phone', title: 'Only phone', views: { phone: { image: 'only-phone.png' } } },
  { id: 'waiting', title: 'Waiting', views: { web: { path: '/waiting' } } },
  { id: 'about', title: 'About', kind: 'guide' },
  { id: 'none', title: 'None', views: { web: null, phone: null } },
]

function makeDocument(cards: Card[] = CARDS): FeatureMapDocument {
  return {
    schemaVersion: '1.0',
    meta: {
      name: 'Shop',
      lang: 'ko',
      frame: 'desktop',
      currentVersion: '1.0.0',
      staleAfterDays: 30,
      audiences: {},
      columns: [
        { key: 'web', label: '웹', kind: 'web' },
        { key: 'phone', label: '휴대폰', kind: 'app' },
      ],
    },
    flows: [{ id: 'main', title: 'Main', cards, edges: [] }],
    versions: [],
  }
}

beforeAll(() => installBrowserShims())
beforeEach(() => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

let link: ViewerLinkState | null = null
const show = (props: Partial<FeatureMapViewerProps> = {}) =>
  render(
    <FeatureMapViewer document={makeDocument()} resolveImageUrl={(path) => path} onLinkStateChange={(state) => (link = state)} {...props} />,
  )
const cardNamed = (title: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-canvas-node], [data-card-id]')].find((card) => within(card).queryByText(title))!
const imageOf = (title: string) => cardNamed(title).querySelector('img')?.getAttribute('src')
const columnSelect = () => screen.queryByRole('button', { name: /^카드 이미지/ })
const chooseColumn = async (name: string) => {
  fireEvent.click(columnSelect()!)
  await act(async () => {
    fireEvent.click(screen.getByRole('option', { name }))
  })
}

describe('the image of a card on the canvas', () => {
  it('is the one the card has, and says why when there is none', () => {
    show()

    expect(imageOf('Both')).toBe('both-web.png')
    expect(imageOf('Only phone')).toBe('only-phone.png')
    expect(cardNamed('Waiting')).toHaveTextContent('아직 안 찍음')
    expect(cardNamed('About')).toHaveTextContent('안내')
    expect(cardNamed('None')).toHaveTextContent('해당 없음')
  })

  it('says the file could not be loaded instead of showing another column', () => {
    show()

    fireEvent.error(cardNamed('Both').querySelector('img')!)

    expect(cardNamed('Both')).toHaveTextContent('이미지를 불러오지 못함')
    expect(imageOf('Both')).toBeUndefined()
    expect(imageOf('Only phone')).toBe('only-phone.png')
  })

  it('does not call a card uncaptured when the host cannot show images', () => {
    show({ resolveImageUrl: undefined })

    expect(cardNamed('Both')).not.toHaveTextContent('아직 안 찍음')
    expect(cardNamed('Waiting')).toHaveTextContent('아직 안 찍음')
  })
})

describe('choosing the column of the card images', () => {
  it('shows only that column and travels in the link', async () => {
    show()

    await chooseColumn('웹')
    expect(imageOf('Both')).toBe('both-web.png')
    expect(cardNamed('Only phone')).toHaveTextContent('이 열에는 없음')
    expect(link?.columnKey).toBe('web')

    await chooseColumn('자동')
    expect(imageOf('Only phone')).toBe('only-phone.png')
    expect(link?.columnKey).toBeUndefined()
  })

  it('keeps the audience filter when the host feeds the link back in', async () => {
    function Host() {
      const [state, setState] = useState<ViewerLinkState | null>(null)
      const [shown] = useState(() => {
        const base = makeDocument([{ ...CARDS[0]!, conditions: { who: ['guest'] } }, CARDS[1]!])
        return { ...base, meta: { ...base.meta, audiences: { guest: { label: '손님' } } } }
      })
      return <FeatureMapViewer document={shown} resolveImageUrl={(path) => path} {...(state && toViewerDefaults(state))} onLinkStateChange={setState} />
    }
    render(<Host />)
    fireEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: /손님/ }))
    expect(cardNamed('Only phone')).toBeUndefined()

    await chooseColumn('휴대폰')

    expect(imageOf('Both')).toBe('both-phone.png')
    expect(cardNamed('Only phone')).toBeUndefined()
  })

  it('is offered only on a canvas whose map has images in two columns', () => {
    const { unmount } = show({ document: makeDocument([CARDS[1]!, CARDS[2]!]) })
    expect(columnSelect()).not.toBeInTheDocument()
    unmount()

    show({ defaultView: 'list' })
    expect(columnSelect()).not.toBeInTheDocument()
  })

  it('stays available when a link chose a column without images, so the choice can be undone', async () => {
    show({ document: makeDocument([CARDS[1]!]), defaultColumnKey: 'web' })
    expect(cardNamed('Only phone')).toHaveTextContent('이 열에는 없음')

    await chooseColumn('자동')

    expect(imageOf('Only phone')).toBe('only-phone.png')
  })

  it.each([
    [undefined, '자동'],
    ['phone', '휴대폰'],
  ])('opens the storyline preview with the choice of the canvas: %s', async (defaultColumnKey, tab) => {
    await act(async () => {
      show({ defaultStory: ['both', 'only-phone'], defaultStoryOpen: true, defaultColumnKey })
    })

    expect(within(screen.getByRole('dialog')).getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('the list', () => {
  beforeEach(() => void show({ defaultView: 'list' }))

  it('tells a missing capture from a file that did not load', () => {
    const both = cardNamed('Both')
    fireEvent.error(both.querySelector('img[src="both-web.png"]')!)

    expect(both).toHaveTextContent('이미지를 불러오지 못함')
    expect(both).not.toHaveTextContent('아직 안 찍음')
    expect(cardNamed('Waiting')).toHaveTextContent('아직 안 찍음')
    expect(cardNamed('Waiting')).not.toHaveTextContent('이미지를 불러오지 못함')
  })

  it('writes where a screenshot came from under it', () => {
    const [info, ...others] = screen.getAllByTestId('shot-info')

    expect(others).toEqual([])
    for (const fact of ['확인함', 'staging', '빌드 2.0.0-rc1', '2026-01-02 찍음']) expect(info).toHaveTextContent(fact)
  })
})

it('hides where a screenshot came from in reader mode', () => {
  show({ isReader: true, defaultView: 'list' })

  expect(screen.queryByTestId('shot-info')).not.toBeInTheDocument()
  expect(document.body).not.toHaveTextContent('staging')
})
