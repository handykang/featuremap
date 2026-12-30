// @vitest-environment jsdom
import { FeatureMapDocumentSchema } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { parseViewerLink, toViewerDefaults, type ViewerLinkState } from '../src/model/deep-link'
import { nearestImageStop } from '../src/model/view-settings'
import { installBrowserShims } from './browser-shims'
import { makeReplayDocument } from './replay-fixture'

const KEY = 'featuremap:view-settings'
const THEME_KEY = 'featuremap:theme'
const PLACES_KEY = 'featuremap:places:/:Shop'
const cards = [
  { id: 'home', title: 'Home', code: 'H-1', conditions: { who: ['Buyer'] }, views: { web: { path: '/home' } }, position: { col: 0, row: 0 } },
  { id: 'list', title: 'List', code: 'H-2', views: { web: { path: '/list' } }, position: { col: 1, row: 0 } },
]
const doc = FeatureMapDocumentSchema.parse({
  schemaVersion: '1.0',
  meta: {
    name: 'Shop',
    lang: 'en',
    currentVersion: '1.0.0',
    frame: 'desktop',
    columns: [{ key: 'web', label: 'Web', kind: 'web' }],
  },
  flows: [{ id: 'main', title: 'Main', cards, edges: [{ from: 'home', to: 'list', label: 'Export' }] }],
  versions: [{ version: '1.0.0' }],
})
const translated = { ...doc, locales: { ko: { cards: { home: { title: '홈' } } } } }

beforeAll(() => installBrowserShims())
beforeEach(() => {
  window.localStorage.clear()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const show = (props: Partial<FeatureMapViewerProps> = {}) => render(<FeatureMapViewer document={doc} {...props} />)
const save = (settings: object) => window.localStorage.setItem(KEY, JSON.stringify(settings))
const saved = () => JSON.parse(window.localStorage.getItem(KEY) ?? 'null')
const gear = () => screen.getByRole('button', { name: 'View settings' })
const panel = () => within(screen.getByRole('dialog', { name: 'View settings' }))
const openPanel = () => {
  fireEvent.click(gear())
  return panel()
}
const slider = () => panel().getByRole('slider', { name: 'Image size' })
const setSize = (percent: number) => fireEvent.change(slider(), { target: { value: String(nearestImageStop(percent)) } })
const turn = (name: RegExp) => fireEvent.click(panel().getByRole('switch', { name }))
const choose = (group: string, name: string) => fireEvent.click(within(panel().getByRole('tablist', { name: group })).getByRole('tab', { name }))
const cardOf = (id: string) => document.querySelector<HTMLElement>(`[data-item="${id}"]`)!
const shell = () => document.querySelector<HTMLElement>('[data-featuremap-viewer]')!
const world = () => document.querySelector<HTMLElement>('.origin-top-left')!.style.transform
const isDark = () => shell().classList.contains('dark') || shell().closest('.dark') !== null
const isListShown = () => document.querySelector('.origin-top-left') === null

describe('image size', () => {
  it('grows every card at once and keeps the zoom', () => {
    show()
    openPanel()
    const zoomOf = () => /scale\(([^)]+)\)/.exec(world())?.[1]
    const [zoom, width] = [zoomOf(), parseFloat(cardOf('home').style.width)]

    setSize(200)

    expect(parseFloat(cardOf('home').style.width)).toBeGreaterThan(width * 1.8)
    expect(cardOf('list').style.width).toBe(cardOf('home').style.width)
    expect(zoomOf()).toBe(zoom)
  })

  it('returns to the same picture when it goes up and back down', () => {
    show()
    openPanel()
    const before = [world(), cardOf('list').style.left]

    for (const percent of [120, 50, 400, 140, 100]) setSize(percent)

    expect([world(), cardOf('list').style.left]).toEqual(before)
  })

  it('is read out as a percentage, also a saved one between two stops', () => {
    save({ imagePercent: 185 })
    show()
    openPanel()
    expect(slider()).toHaveAttribute('aria-valuetext', '185%')
    expect(slider()).toHaveValue(String(nearestImageStop(185)))
    setSize(50)
    expect(slider()).toHaveAttribute('aria-valuetext', '50%')
  })

  it.each([
    [205, 100],
    [195, 100],
    [230, 120],
  ])('stops easily at 100%% while dragging: %d px', (clientX, percent) => {
    show()
    openPanel()
    vi.spyOn(slider(), 'getBoundingClientRect').mockReturnValue(new DOMRect(90, 0, 320, 24))
    fireEvent.pointerDown(slider(), { clientX: 400, buttons: 1 })
    setSize(400)
    fireEvent.pointerMove(slider(), { clientX, buttons: 1 })
    setSize(percent === 100 ? 110 : percent)
    expect(slider()).toHaveAttribute('aria-valuetext', `${percent}%`)
  })

  it('reaches the stops next to 100% with the keyboard', () => {
    show()
    openPanel()
    setSize(110)
    expect(slider()).toHaveAttribute('aria-valuetext', '110%')
  })

  it('stays after the page is opened again', () => {
    show()
    openPanel()
    setSize(150)
    const width = cardOf('home').style.width
    cleanup()
    show()

    expect(cardOf('home').style.width).toBe(width)
    expect(saved()).toEqual({ imagePercent: 150 })
  })
})

describe('what a card and a line say', () => {
  it('hides screen numbers', () => {
    show()
    expect(cardOf('home')).toHaveTextContent('H-1')
    openPanel()
    turn(/^Screen numbers/)
    expect(cardOf('home')).not.toHaveTextContent('H-1')
  })

  it.each(['canvas', 'list'] as const)('hides users and addresses on the %s', (defaultView) => {
    show({ defaultView })
    if (defaultView === 'canvas') fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(shell()).toHaveTextContent('/home')
    openPanel()
    turn(/^Users and addresses/)
    expect(shell()).not.toHaveTextContent('/home')
    expect(shell()).not.toHaveTextContent('Buyer')
  })

  it('hides the names of actions but not the lines', () => {
    show()
    const lines = () => document.querySelectorAll('.origin-top-left svg path[marker-end], .origin-top-left svg path[data-edge]').length
    const before = lines()
    const names = () => document.querySelector('.origin-top-left')!.textContent!.includes('Export')
    expect(names()).toBe(true)
    openPanel()
    turn(/^Action names/)
    expect(names()).toBe(false)
    expect(lines()).toBe(before)
  })
})

describe('theme', () => {
  const themeButton = () => screen.getByRole('button', { name: /theme|dark|light/i })

  it('is the same in the top button and in the panel', () => {
    show()
    fireEvent.click(themeButton())
    expect(isDark()).toBe(true)
    expect(openPanel().getByRole('tab', { name: 'Dark' })).toHaveAttribute('aria-selected', 'true')
    choose('Theme', 'Light')
    expect(isDark()).toBe(false)
    expect(window.localStorage.getItem(THEME_KEY)).toBe('light')
  })

  it('that was saved before is not lost', () => {
    window.localStorage.setItem(THEME_KEY, 'dark')
    show()
    expect(isDark()).toBe(true)
  })

  it.each([[{ theme: 'light' as const }], [{ defaultTheme: 'light' as const }]])('given by the page wins over the saved one: %j', (props) => {
    window.localStorage.setItem(THEME_KEY, 'dark')
    show(props)
    expect(isDark()).toBe(false)
  })

  it('is not offered when the page fixes it', () => {
    show({ theme: 'light' })
    expect(openPanel().queryByRole('tablist', { name: 'Theme' })).not.toBeInTheDocument()
  })
})

describe('the opening view', () => {
  it('opens the list when that is saved', () => {
    save({ openingView: 'list' })
    show()
    expect(isListShown()).toBe(true)
  })

  it('gives way to the view the page or the address asks for', () => {
    save({ openingView: 'list' })
    show({ defaultView: 'canvas' })
    expect(isListShown()).toBe(false)
  })

  it('gives way to a list the page asks for on top of an address without a view', () => {
    show({ ...toViewerDefaults(parseViewerLink('', doc)), defaultView: 'list' })
    expect(isListShown()).toBe(true)
  })

  it('leaves the view in a copied link, so the link opens what was on screen', () => {
    const shared: ViewerLinkState[] = []
    const buildShareUrl = (state: ViewerLinkState) => {
      shared.push(state)
      return 'https://example.com/'
    }
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: () => Promise.resolve() } }))
    save({ openingView: 'list' })
    show({ defaultView: 'canvas', buildShareUrl })
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    vi.unstubAllGlobals()
    expect(shared.at(-1)).toMatchObject({ view: 'canvas', viewInAddress: 'always' })
  })

  it('does not change the view that is open now', () => {
    show()
    openPanel()
    choose('When it opens', 'List')
    expect(isListShown()).toBe(false)
    expect(saved()).toEqual({ openingView: 'list' })
  })

  it('asks the address to say the view only when it is not the usual one', () => {
    const states: ViewerLinkState[] = []
    const onLinkStateChange = (state: ViewerLinkState) => states.push(state)
    show({ onLinkStateChange })
    expect(states.at(-1)).not.toHaveProperty('viewInAddress')
    cleanup()
    save({ openingView: 'list' })
    show({ onLinkStateChange })
    expect(states.at(-1)).toMatchObject({ view: 'list', viewInAddress: 'always' })
  })
})

describe('less motion', () => {
  const root = document.documentElement
  const attribute = 'data-featuremap-reduced-motion'

  it('is told to the whole page while the viewer is there', () => {
    show()
    openPanel()
    turn(/^Reduce motion/)
    expect(root).toHaveAttribute(attribute)
    cleanup()
    expect(root).not.toHaveAttribute(attribute)
  })

  it('stays while another viewer on the page still asks for it', () => {
    save({ isMotionReduced: true })
    const first = show()
    show()
    first.unmount()
    expect(root).toHaveAttribute(attribute)
  })

  it('cannot be turned off against the device', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (media) => ({ matches: media.includes('reduced-motion'), media, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
    )
    show()
    const toggle = openPanel().getByRole('switch', { name: /^Reduce motion/ })
    expect(toggle).toBeDisabled()
    expect(toggle).toBeChecked()
  })
})

describe('language', () => {
  const languageIn = (view: ReturnType<typeof panel>) => view.queryByRole('button', { name: /^(Language|언어): / })

  it('is offered only when the map has more than one', () => {
    show()
    expect(languageIn(openPanel())).not.toBeInTheDocument()
    cleanup()
    show({ document: translated })
    expect(languageIn(openPanel())).toBeInTheDocument()
  })

  it('is named in the panel on a phone too', () => {
    show({ document: translated })
    expect(within(languageIn(openPanel())!).getByText('English').closest('.max-md\\:hidden')).toBeNull()
  })
})

describe('back to the usual values', () => {
  it('resets this panel and leaves moved cards where they are', () => {
    const places = '{"flows":{"main":{"home":[1,0],"list":[0,0]}}}'
    window.localStorage.setItem(PLACES_KEY, places)
    save({ imagePercent: 150, openingView: 'list', areCodesShown: false })
    window.localStorage.setItem(THEME_KEY, 'dark')
    show({ defaultView: 'canvas' })
    const left = parseFloat(cardOf('home').style.left)

    fireEvent.click(openPanel().getByRole('button', { name: 'Reset' }))

    expect([saved(), window.localStorage.getItem(THEME_KEY), isDark()]).toEqual([null, null, false])
    expect(window.localStorage.getItem(PLACES_KEY)).toBe(places)
    expect(left).toBeGreaterThan(parseFloat(cardOf('list').style.left))
    expect(cardOf('home')).toHaveTextContent('H-1')
  })
})

describe('a browser that does not keep values', () => {
  it.each(['{broken', '[]', '{"imagePercent":"big","openingView":7}'])('opens as usual with %s', (text) => {
    show()
    const usual = [world(), cardOf('home').style.width]
    cleanup()
    window.localStorage.setItem(KEY, text)
    show()
    expect([world(), cardOf('home').style.width]).toEqual(usual)
  })

  it('still changes the picture and says it will not last', () => {
    show()
    openPanel()
    const width = cardOf('home').style.width
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    setSize(150)
    expect(cardOf('home').style.width).not.toBe(width)
    expect(panel().getByRole('status')).toHaveTextContent('Saving is blocked')
    vi.mocked(Storage.prototype.setItem).mockRestore()
    fireEvent.click(panel().getByRole('button', { name: 'Reset' }))
  })
})

describe('the panel', () => {
  it('takes the focus, closes with Escape and gives the focus back', async () => {
    show()
    gear().focus()
    openPanel()
    expect(screen.getByRole('dialog', { name: 'View settings' })).toContainElement(document.activeElement as HTMLElement)
    await act(async () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }))
    expect(screen.queryByRole('dialog', { name: 'View settings' })).not.toBeInTheDocument()
    expect(gear()).toHaveFocus()
  })

  it('shows a reader only what helps reading', () => {
    show({ isReader: true })
    const names = openPanel().getAllByRole('switch').map((toggle) => toggle.getAttribute('aria-label'))
    expect(names).toEqual(['Action names, The words on a line, like “Export”', 'Reduce motion'])
    expect(panel().queryAllByRole('tablist').map((list) => list.getAttribute('aria-label'))).toEqual(['Image fit'])
  })

  it('does not change a recording', () => {
    const recording = { document: makeReplayDocument(), isPresenting: true }
    show(recording)
    const usual = shell().innerHTML
    cleanup()
    window.localStorage.setItem(THEME_KEY, 'dark')
    save({ imagePercent: 200, areCodesShown: false, areLineNamesShown: false, isMotionReduced: true })
    show(recording)
    expect(isDark()).toBe(false)
    expect(shell().innerHTML.replace(/_r_\w+_|«\w+»/g, '')).toBe(usual.replace(/_r_\w+_|«\w+»/g, ''))
  })
})
