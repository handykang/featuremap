// @vitest-environment jsdom
import { FeatureMapDocumentSchema, type FeatureMapDocument } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { installBrowserShims } from './browser-shims'

const cardAt = (id: string, title: string, col: number, row = 0) => ({ id, title, position: { col, row } })
const cards = [cardAt('home', 'Home', 0), cardAt('list', 'List', 1), cardAt('item', 'Item', 2)]
const edges = [{ from: 'home', to: 'list' }, { from: 'list', to: 'item' }]
const flows = [{ id: 'main', title: 'Main', cards, edges }]
const earlier = [{ id: 'main', title: 'Main', cards: [...cards, cardAt('gone', 'Gone', 0, 1)], edges }]
const doc = FeatureMapDocumentSchema.parse({
  schemaVersion: '1.0',
  meta: { name: 'Shop', lang: 'en', currentVersion: '2.0.0', frame: 'desktop', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
  flows,
  versions: [{ version: '1.0.0', snapshot: { flows: earlier } }, { version: '2.0.0' }],
})
const KEY = 'featuremap:places:/:Shop'

beforeAll(() => installBrowserShims())
beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const show = (props: Partial<FeatureMapViewerProps> = {}) => render(<FeatureMapViewer document={doc} {...props} />)
const cardOf = (id: string) => document.querySelector<HTMLElement>(`[data-item="${id}"]`)!
const placesOf = () => Object.fromEntries([...document.querySelectorAll<HTMLElement>('[data-item]')].map(({ dataset, style }) => [dataset.item, `${style.left} ${style.top}`]))
const reset = () => screen.queryByRole('button', { name: /^Back to the original layout/ })

function moveByKeys(id: string, title: string, ...keys: string[]) {
  fireEvent.pointerEnter(cardOf(id), { pointerType: 'mouse' })
  const grip = screen.getByRole('button', { name: `Move ${title}` })
  for (const key of ['Enter', ...keys]) fireEvent.keyDown(grip, { key })
}

it('swaps two cards, marks them and saves them for this map only', () => {
  show()
  const before = placesOf()

  moveByKeys('home', 'Home', 'ArrowRight', 'Enter')

  expect(placesOf()).toEqual({ ...before, home: before.list, list: before.home })
  expect(within(cardOf('home')).getByText('Moved')).toBeInTheDocument()
  expect(JSON.parse(window.localStorage.getItem(KEY)!)).toEqual({ flows: { main: { home: [1, 0], list: [0, 0] } } })
  cleanup()
  show({ document: { ...doc, meta: { ...doc.meta, name: 'Other shop' } } })
  expect(placesOf()).toEqual(before)
})

it('says what will happen in the next cell to a screen reader', () => {
  show()

  moveByKeys('home', 'Home', 'ArrowRight')
  expect(screen.getByText('Column 2, row 1. List will move to the free place.')).toBeInTheDocument()

  fireEvent.keyDown(screen.getByRole('button', { name: 'Move Home' }), { key: 'ArrowUp' })
  expect(screen.getByText('New row above.')).toBeInTheDocument()
})

it.each(['{broken', '{"flows":{"main":{"home":["x",null]}}}', '{"flows":{"main":{"missing":[0,0]}}}'])('shows the original places when %s is saved', (saved) => {
  show()
  const before = placesOf()
  cleanup()
  window.localStorage.setItem(KEY, saved)

  show()

  expect(placesOf()).toEqual(before)
  expect(reset()).not.toBeInTheDocument()
})

it('still moves cards when the browser refuses to save, and puts them back on request', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  const blocked = { ...doc, meta: { ...doc.meta, name: 'Blocked shop' } }
  show({ document: blocked })
  const before = placesOf()

  moveByKeys('home', 'Home', 'ArrowDown', 'Enter')
  expect(placesOf()).not.toEqual(before)
  expect(document.querySelector('[data-places-notice="unsaved"]')).toBeInTheDocument()

  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  fireEvent.click(reset()!)
  expect(placesOf()).toEqual(before)
})

it('keeps a removed card clear of a moved one while comparing', () => {
  window.localStorage.setItem(KEY, JSON.stringify({ flows: { main: { item: [0, 1] } } }))

  show({ defaultDiffEnabled: true })

  const places = Object.values(placesOf())
  expect(places).toHaveLength(4)
  expect(new Set(places).size).toBe(4)
  expect(reset()).toHaveAccessibleName(/, 1 moved$/)
})

it('takes moved cards over from another tab', async () => {
  show()
  const before = placesOf()
  window.localStorage.setItem(KEY, JSON.stringify({ flows: { main: { item: [2, 1] } } }))
  fireEvent(window, new StorageEvent('storage', { key: KEY }))

  await waitFor(() => expect(placesOf()).not.toEqual(before))
})

it('picks several cards without opening details, and lets go when a flow is chosen', () => {
  show()
  fireEvent.click(cardOf('home'), { shiftKey: true })
  fireEvent.click(cardOf('list'))

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getAllByText('2 selected')).not.toHaveLength(0)
  expect(cardOf('home')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Move 2 screens together' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(cardOf('home')).not.toHaveAttribute('aria-pressed')
})

it('shows the same list whether or not cards were moved', () => {
  const original = show({ defaultView: 'list' }).container.textContent
  cleanup()
  window.localStorage.setItem(KEY, JSON.stringify({ flows: { main: { home: [2, 0], item: [0, 0] } } }))

  expect(show({ defaultView: 'list' }).container.textContent).toBe(original)
})

it('works for a reader, and hides while a card is being read', () => {
  show({ isReader: true })
  moveByKeys('home', 'Home', 'ArrowRight', 'Enter')
  expect(reset()).toBeInTheDocument()

  fireEvent.click(cardOf('item'))

  expect(reset()).not.toBeInTheDocument()
  expect(document.querySelector('[data-grip]')).toBeNull()
})

it('draws the original places while presenting a replay', () => {
  show()
  const before = placesOf()
  cleanup()
  window.localStorage.setItem(KEY, JSON.stringify({ flows: { main: { home: [1, 0], list: [0, 0] } } }))

  show({ isPresenting: true })

  expect(placesOf()).toEqual(before)
})

it('keeps the handle that is being pressed when another card loses focus', () => {
  vi.useFakeTimers()
  show()
  fireEvent.focus(cardOf('list'))
  fireEvent.pointerEnter(cardOf('home'), { pointerType: 'mouse' })
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Move Home' }), { button: 0, pointerId: 1 })
  fireEvent.blur(cardOf('list'))
  act(() => vi.advanceTimersByTime(1000))

  expect(screen.getByRole('button', { name: 'Move Home' })).toBeInTheDocument()
  vi.useRealTimers()
})

it('lets go when the card being moved disappears from the map', () => {
  const { rerender } = show()
  moveByKeys('home', 'Home', 'ArrowRight')
  rerender(<FeatureMapViewer document={{ ...doc, flows: [{ ...doc.flows[0]!, cards: doc.flows[0]!.cards.slice(1), edges: [] }] }} />)

  expect(document.querySelector('[data-move-target]')).toBeNull()
  fireEvent.pointerEnter(cardOf('list'), { pointerType: 'mouse' })
  expect(screen.getByRole('button', { name: 'Move List' })).toBeInTheDocument()
})

it('names a card that a filter hides when it has to make room', () => {
  const audiences = { staff: { label: 'Staff', tone: 'violet' }, guest: { label: 'Guest', tone: 'violet' } } as const
  const [first, second, third] = doc.flows[0]!.cards
  const mixed = [{ ...first!, position: undefined, conditions: { who: ['guest'] } }, { ...second!, position: undefined, conditions: { who: ['staff'] } }, { ...third!, position: undefined, conditions: { who: ['guest'] } }]
  show({ document: { ...doc, meta: { ...doc.meta, name: 'Filtered shop', audiences }, flows: [{ ...doc.flows[0]!, cards: mixed, edges: [] }] } as unknown as FeatureMapDocument })
  fireEvent.click(screen.getByRole('button', { name: /^Guest/ }))
  expect(cardOf('list')).toBeNull()

  moveByKeys('home', 'Home', 'ArrowRight')

  expect(screen.getByText('Column 2, row 1. List will move to the free place.')).toBeInTheDocument()
  expect(document.querySelector('[data-move-room="list"]')).toHaveTextContent('List')
})

it('does not offer to undo a reset of another map', () => {
  const { rerender } = show()
  moveByKeys('home', 'Home', 'ArrowRight', 'Enter')
  fireEvent.click(reset()!)
  expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()

  rerender(<FeatureMapViewer document={{ ...doc, meta: { ...doc.meta, name: 'Third shop' } }} />)

  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

it('does not draw every card again when the pointer passes over one', () => {
  const pictured = doc.flows[0]!.cards.map((card) => ({ ...card, views: { web: { image: `${card.id}.png` } } }))
  const resolveImageUrl = vi.fn((path: string) => `/${path}`)
  show({ document: { ...doc, flows: [{ ...doc.flows[0]!, cards: pictured }] } as unknown as FeatureMapDocument, resolveImageUrl })
  resolveImageUrl.mockClear()

  fireEvent.pointerEnter(cardOf('home'), { pointerType: 'mouse' })

  expect(resolveImageUrl.mock.calls.flat()).not.toContain('item.png')
})

it('leaves browser shortcuts alone while a card is held', () => {
  show()
  moveByKeys('home', 'Home', 'ArrowRight')

  expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Move Home' }), { key: 'r', metaKey: true })).toBe(true)
})
