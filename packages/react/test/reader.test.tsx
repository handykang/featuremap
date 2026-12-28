// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { FeatureMapDocument } from '@featuremap/schema/browser'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { VIEWER_TEXT } from '../src/model/viewer-text'
import { installBrowserShims } from './browser-shims'
import { makeReplayDocument, REPLAY } from './replay-fixture'

const DEVELOPER_WORDS = ['5W1H', 'agent', 'codeRefs', 'guards', 'src/login.ts', '육하원칙', '미확인', 'Unverified']

function useScreenWidth(width: number) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: width <= Number(/max-width: ([\d.]+)px/.exec(query)?.[1] ?? 0),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  )
}

function makeTwoScreenDocument({ cover }: { cover?: string } = {}): FeatureMapDocument {
  const base = makeDocument()
  const [flow] = base.flows
  const card = { id: 'login', title: 'Login', views: { web: { image: 'login-web.png' }, phone: { image: 'login-phone.png' } }, ...(cover ? { cover } : {}) }
  return {
    ...base,
    meta: {
      ...base.meta,
      frame: 'desktop',
      columns: [
        { key: 'web', label: '컴퓨터', kind: 'web' },
        { key: 'phone', label: '휴대폰', kind: 'web', frame: 'phone' },
      ],
    },
    flows: [{ ...flow!, cards: [card], edges: [] }],
  }
}

function makeDocument({ lang = 'ko', replays = [] }: { lang?: 'ko' | 'en'; replays?: FeatureMapDocument['replays'] } = {}): FeatureMapDocument {
  const base = makeReplayDocument(replays)
  const [flow] = base.flows
  if (!flow) throw new Error('the fixture has one flow')
  const [login, ...others] = flow.cards
  if (!login) throw new Error('the fixture has cards')
  return {
    ...base,
    meta: { ...base.meta, lang },
    flows: [
      {
        ...flow,
        cards: [
          {
            ...login,
            conditions: { what: '이름을 적는다', when: '처음 왔을 때', where: '오른쪽 위 단추', why: 'src/login.ts' },
            agent: { codeRefs: ['src/login.ts'], guards: ['src/login.ts'] },
          },
          ...others,
        ],
      },
    ],
  }
}

beforeAll(() => installBrowserShims())
beforeEach(() => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
})
afterEach(() => {
  cleanup()
  document.documentElement.classList.remove('dark')
  vi.restoreAllMocks()
})

const show = (props: Partial<FeatureMapViewerProps> = {}) => render(<FeatureMapViewer document={makeDocument()} isReader {...props} />)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const position = () => screen.getByTestId('reader-position').textContent

describe('reader mode', () => {
  it('shows a card in plain words without developer information', () => {
    show({ defaultSelectedCardId: 'login' })

    const card = within(screen.getByRole('dialog', { name: 'Login' }))
    expect(card.getByText('이 화면에서 하는 일')).toBeInTheDocument()
    expect(card.getByText('이름을 적는다')).toBeInTheDocument()
    expect(card.getByText('처음 왔을 때')).toBeInTheDocument()
    expect(card.getByRole('heading', { name: '어디서 여나요' }).nextSibling).toHaveTextContent('오른쪽 위 단추')
    for (const word of DEVELOPER_WORDS) expect(document.body).not.toHaveTextContent(word)
  })

  it('leaves out the headings a card has no text for', () => {
    show({ defaultSelectedCardId: 'home' })

    expect(screen.queryByText('이 화면에서 하는 일')).not.toBeInTheDocument()
    expect(screen.queryByText('언제 보이나요')).not.toBeInTheDocument()
    expect(screen.queryByText('여기서 갈 수 있는 화면')).not.toBeInTheDocument()
  })

  it.each([
    [390, 'login-phone.png'],
    [1440, 'login-web.png'],
  ])('opens a card at %ipx with %s', (width, image) => {
    useScreenWidth(width)
    show({ document: makeTwoScreenDocument(), defaultSelectedCardId: 'login', resolveImageUrl: (path) => path })

    expect(within(screen.getByRole('dialog', { name: 'Login' })).getByRole('img', { name: 'Login 화면' })).toHaveAttribute('src', image)
  })

  it.each([
    [390, 'login-phone.png'],
    [1440, 'login-web.png'],
  ])('lists a card at %ipx with %s', (width, image) => {
    useScreenWidth(width)
    show({ document: makeTwoScreenDocument(), defaultView: 'list', resolveImageUrl: (path) => path })

    expect(within(screen.getByRole('main')).getByRole('img', { name: 'Login 화면' })).toHaveAttribute('src', image)
  })

  it('lets the cover of a card win over the phone screen', () => {
    useScreenWidth(390)
    show({ document: makeTwoScreenDocument({ cover: 'web' }), defaultSelectedCardId: 'login', defaultView: 'list', resolveImageUrl: (path) => path })

    const images = screen.getAllByRole('img', { name: 'Login 화면', hidden: true })
    expect(images.map((image) => image.getAttribute('src'))).toEqual(['login-web.png', 'login-web.png'])
  })

  it('keeps the other screens reachable when one image fails to load', () => {
    show({ document: makeTwoScreenDocument(), defaultSelectedCardId: 'login', resolveImageUrl: (path) => path })
    const card = within(screen.getByRole('dialog', { name: 'Login' }))

    fireEvent.error(card.getByRole('img', { name: 'Login 화면' }))
    expect(card.getByText('이미지를 불러오지 못함')).toBeInTheDocument()

    fireEvent.click(card.getByRole('tab', { name: '휴대폰' }))
    expect(card.getByRole('img', { name: 'Login 화면' })).toHaveAttribute('src', 'login-phone.png')
    expect(card.queryByText('이미지를 불러오지 못함')).not.toBeInTheDocument()
  })

  it('writes flow titles as they are', () => {
    show()

    expect(screen.getAllByText('Main').some((title) => title.classList.contains('uppercase'))).toBe(false)
  })

  it('closes the card when the tour starts from the top bar', () => {
    const onLinkStateChange = vi.fn()
    show({ document: makeDocument({ replays: [REPLAY] }), defaultSelectedCardId: 'home', onLinkStateChange })

    click('순서대로 보기')

    expect(onLinkStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ cardId: null, replayId: REPLAY.id }))
  })

  it('goes back to the list after a tour that started there', () => {
    show({ document: makeDocument({ replays: [REPLAY] }), defaultView: 'list' })
    click('순서대로 보기')

    click(VIEWER_TEXT.ko('closeReplay'))

    expect(screen.getByRole('tab', { name: '목록', selected: true })).toBeInTheDocument()
  })

  it('has no developer tools', () => {
    show()

    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByText('1.0.0')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: VIEWER_TEXT.ko('openSidebar') })).not.toBeInTheDocument()
  })

  it('goes card by card when the map has no replay', () => {
    show()

    click('순서대로 보기')
    expect(position()).toBe('1 / 3')
    click('다음')
    expect(position()).toBe('2 / 3')
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(position()).toBe('3 / 3')
    expect(screen.getByRole('button', { name: '완료' })).toBeInTheDocument()
  })

  it('plays the replay when the map has one', () => {
    show({ document: makeDocument({ replays: [REPLAY] }) })

    click('순서대로 보기')

    expect(screen.getByTestId('replay-step')).toHaveTextContent('1/3')
  })

  it('keeps the keyboard on the button that moves to the next card', () => {
    show({ defaultSelectedCardId: 'login' })
    const next = screen.getByRole('button', { name: '다음' })
    next.focus()

    fireEvent.click(next)

    expect(position()).toBe('2 / 3')
    expect(screen.getByRole('button', { name: '다음' })).toHaveFocus()
  })

  it('moves the keyboard to the new title after choosing a next screen', () => {
    show({ defaultSelectedCardId: 'login' })
    const link = screen.getByRole('button', { name: /Home.*Enter/ })
    link.focus()

    fireEvent.click(link)

    expect(screen.getByRole('heading', { name: 'Home' })).toHaveFocus()
  })

  it('leaves the arrow keys to the search box', () => {
    show({ defaultSelectedCardId: 'login' })
    fireEvent.keyDown(window, { key: 'k', metaKey: true })

    fireEvent.keyDown(screen.getByPlaceholderText(VIEWER_TEXT.ko('readerSearchPlaceholder')), { key: 'ArrowRight' })

    expect(position()).toBe('1 / 3')
  })

  it('opens the whole map when the link names a card of another flow', () => {
    const base = makeDocument()
    const other = { id: 'other', title: 'Other', cards: [{ id: 'far', title: 'Far' }], edges: [] }
    const onLinkStateChange = vi.fn()
    show({ document: { ...base, flows: [...base.flows, other] }, defaultFlowId: 'main', defaultSelectedCardId: 'far', onLinkStateChange })

    expect(onLinkStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ flowId: 'all', cardId: 'far' }))
  })

  it('shows every flow while a linked replay plays', () => {
    const base = makeDocument({ replays: [REPLAY] })
    const other = { id: 'other', title: 'Other', cards: [{ id: 'far', title: 'Far' }], edges: [] }
    show({ document: { ...base, flows: [...base.flows, other] }, defaultFlowId: 'other', defaultReplayId: REPLAY.id })

    expect(screen.getByTestId('replay-step')).toBeInTheDocument()
  })

  it('moves to a next screen from the card', () => {
    const onLinkStateChange = vi.fn()
    show({ defaultSelectedCardId: 'login', onLinkStateChange })

    fireEvent.click(screen.getByRole('button', { name: /Home.*Enter/ }))

    expect(onLinkStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ cardId: 'home' }))
  })

  it('shows the product name as a link home and a small featuremap mark', () => {
    show({ brandLink: { href: '/', label: '홈으로' }, logoUrl: 'logo.svg' })

    const brand = screen.getByRole('link', { name: '홈으로' })
    expect(brand).toHaveAttribute('href', '/')
    expect(brand).toHaveTextContent('Shop')
    expect(brand.querySelector('img')).toHaveAttribute('src', 'logo.svg')
    expect(screen.getByRole('link', { name: VIEWER_TEXT.ko('readerMadeWith') })).toBeInTheDocument()
  })

  it('speaks the language of the map', () => {
    show({ document: makeDocument({ lang: 'en' }) })

    expect(screen.getByRole('button', { name: 'Take the tour' })).toBeInTheDocument()
    expect(document.querySelector('[data-reader]')).toHaveAttribute('lang', 'en')
  })
})

describe('developer mode', () => {
  it('uses the language of the map unless one is given', () => {
    const { unmount } = render(<FeatureMapViewer document={makeDocument()} />)
    expect(screen.getByRole('button', { name: VIEWER_TEXT.ko('openSidebar') })).toBeInTheDocument()
    unmount()

    render(<FeatureMapViewer document={makeDocument()} language="en" />)
    expect(screen.getByRole('button', { name: 'Open sidebar' })).toBeInTheDocument()
  })

  it('has no theme switch when the theme is fixed', () => {
    render(<FeatureMapViewer document={makeDocument({ lang: 'en' })} theme="dark" />)

    expect(document.documentElement).toHaveClass('dark')
    expect(screen.queryByRole('button', { name: /theme/i })).not.toBeInTheDocument()
  })
})
