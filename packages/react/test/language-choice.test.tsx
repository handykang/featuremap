// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import { localizeMap, type FeatureMapDocument, type Locale } from '@featuremap/schema/browser'
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import type { ViewerLinkState } from '../src/model/deep-link'
import { buildVersionViewModel } from '../src/model/versions'
import { installBrowserShims } from './browser-shims'
import { makeReplayDocument, REPLAY } from './replay-fixture'

describe('language of the viewer', () => {
  let doc: FeatureMapDocument
  let link: ViewerLinkState | null = null

  beforeAll(async () => {
    installBrowserShims()
    doc = await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))
  })

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  const show = (props: Partial<FeatureMapViewerProps> = {}) =>
    render(<FeatureMapViewer document={doc} onLinkStateChange={(state) => (link = state)} {...props} />)
  const chooser = () => screen.getByRole('button', { name: /^(Language|언어|言語): / })
  const pick = async (name: string) => {
    fireEvent.click(chooser())
    fireEvent.click(await screen.findByRole('option', { name }))
  }
  const shell = () => document.querySelector<HTMLElement>('[data-featuremap-viewer]')!

  it.each([[{}], [{ isReader: true }]])('offers no choice for a map in one language: %j', (props) => {
    show({ document: { ...doc, locales: undefined }, ...props })

    expect(screen.queryByRole('button', { name: /^Language/ })).not.toBeInTheDocument()
    expect(link).not.toHaveProperty('language')
  })

  it('names each language in its own words', async () => {
    show()
    fireEvent.click(chooser())

    const options = await screen.findAllByRole('option')

    expect(options.map((option) => option.textContent)).toEqual(['English', '한국어', '日本語'])
    expect(options.map((option) => option.querySelector('[lang]')?.getAttribute('lang'))).toEqual(['en', 'ko', 'ja'])
    expect(document.querySelector('select')).toBeNull()
  })

  it('is chosen with the keyboard alone', async () => {
    const user = userEvent.setup()
    const onLanguageChange = vi.fn()
    show({ onLanguageChange })
    chooser().focus()

    await user.keyboard('{ArrowDown}')
    await user.keyboard('{ArrowDown}{Enter}')

    expect(onLanguageChange).toHaveBeenCalledWith('ko')
    expect(shell()).toHaveAttribute('lang', 'ko')
  })

  it('changes the map and the buttons together, and keeps what is open', async () => {
    show({ defaultFlowId: 'checkout', defaultSelectedCardId: 'payment', defaultDiffEnabled: true, defaultBaseVersion: '1.0.0' })
    const before = link

    await pick('日本語')

    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'お支払い' })).toBeInTheDocument()
    expect(screen.getAllByText('いつ').length).toBeGreaterThan(0)
    expect(link).toEqual({ ...before, language: 'ja' })
    expect(screen.queryByText('Payment')).not.toBeInTheDocument()
  })

  it.each([[{}], [{ isReader: true }]])('keeps the zoom: %j', async (props) => {
    show(props)
    const scaleOf = () => /scale\(([^)]+)\)/.exec(document.querySelector<HTMLElement>('.origin-top-left')!.style.transform)?.[1]
    const before = scaleOf()

    await pick('한국어')

    expect(before).toBeDefined()
    expect(scaleOf()).toBe(before)
  })

  it('marks the text that is still in the default language', () => {
    show({ defaultView: 'list', language: 'ko', document: { ...doc, locales: { ko: { cards: { cart: { title: '장바구니' } } } } } })

    expect(screen.getByText('Payment').closest('[lang]')).toHaveAttribute('lang', 'en')
    expect(screen.getByText('장바구니').closest('[lang]')).toHaveAttribute('lang', 'ko')
    expect(screen.getAllByText('누가')[0]!.closest('[lang]')).toHaveAttribute('lang', 'ko')
  })

  it('shows the rules of a screen in the chosen language, and its code names as they are', () => {
    const card = doc.flows.flatMap(({ cards }) => cards).find(({ id }) => id === 'login-form')!
    show({ language: 'ko', defaultSelectedCardId: card.id, document: { ...doc, locales: { ko: { cards: { [card.id]: { agent: { guards: ['로그인한 사람은 홈으로 간다'] } } } } } } })

    expect(screen.getByText('로그인한 사람은 홈으로 간다').closest('[lang]')).toHaveAttribute('lang', 'ko')
    expect(screen.queryByText(card.agent!.guards![0]!)).toBeNull()
    expect(screen.getByText(card.agent!.codeRefs![0]!)).toBeVisible()
  })

  it('opens in the default language when the asked one is not in the map', () => {
    show({ language: 'ja', document: { ...doc, locales: { ko: { meta: { name: '쇼프런트' } } } } })

    expect(shell()).toHaveAttribute('lang', 'en')
    expect(chooser()).toHaveAccessibleName('Language: English')
  })

  it('follows the page that shows it', async () => {
    const { rerender } = show({ language: 'ko' })
    await pick('日本語')
    expect(shell()).toHaveAttribute('lang', 'ja')

    rerender(<FeatureMapViewer document={doc} language="en" />)

    expect(shell()).toHaveAttribute('lang', 'en')
  })

  it('searches in the chosen language', () => {
    show({ language: 'ja', defaultCommandPaletteOpen: true })

    fireEvent.change(screen.getByRole('combobox'), { target: { value: '領収書' } })

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([expect.stringContaining('注文完了')])
  })

  it('finds the same changes, on the same lines, in every language', () => {
    const changed = { ...doc, flows: doc.flows.map((flow) => (flow.id === 'checkout' ? { ...flow, edges: [{ from: 'cart', to: 'payment', label: 'Buy' }] } : flow)) }
    const modelIn = (language: 'en' | 'ja') => buildVersionViewModel(localizeMap(changed, language).document, '1.2.0', '1.1.0', true, changed)

    const [source, shown] = [modelIn('en'), modelIn('ja')]

    expect([...shown.edgeChangesByKey.keys()]).toEqual([...source.edgeChangesByKey.keys()])
    expect([...shown.cardChangesByKey.keys()]).toEqual([...source.cardChangesByKey.keys()])
    expect(shown.diffSummary).toEqual(source.diffSummary)
  })

  it('keeps the replay running where it is', async () => {
    const locale: Locale = { replays: { checkout: { title: '購入', steps: { login: { 'Press login': 'ログインを押す', 'Write a name': '名前を書く' } } } } }
    show({ document: { ...makeReplayDocument([REPLAY]), locales: { ja: locale } }, defaultReplayId: 'checkout' })
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    expect(screen.getByTestId('replay-step').parentElement).toHaveTextContent('2/3Write a name')

    await pick('日本語')

    expect(screen.getByTestId('replay-step').parentElement).toHaveTextContent('2/3名前を書く')
    expect(screen.getByRole('button', { name: '再生' })).toBeInTheDocument()
  })

  it('offers no language in the reader when only hidden text is translated', () => {
    show({ isReader: true, document: { ...doc, locales: { ja: { cards: { cart: { conditions: { ifBlocked: '秘密' } } } } } } })

    expect(screen.queryByRole('button', { name: /^Language/ })).not.toBeInTheDocument()
  })
})
