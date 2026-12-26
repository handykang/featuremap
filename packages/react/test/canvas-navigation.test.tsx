// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { installBrowserShims } from './browser-shims'

const CARD_COUNT = 9

describe('canvas navigation', () => {
  let doc: Awaited<ReturnType<typeof loadFeatureMap>>

  beforeAll(async () => {
    installBrowserShims()
    doc = await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))
  })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 90, 44))
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const show = (props: Partial<FeatureMapViewerProps> = {}) => render(<FeatureMapViewer document={doc} {...props} />)
  const position = () => screen.getByTestId('card-position').textContent
  const world = () => document.querySelector<HTMLElement>('.origin-top-left')!.style.transform
  const currentNode = () => document.querySelector('[data-canvas-node][aria-current="true"]')
  const dimmedNodes = () => document.querySelectorAll('[data-canvas-node].opacity-15')
  const advance = (milliseconds: number) => act(() => vi.advanceTimersByTime(milliseconds))
  const settle = () => advance(1500)
  const key = (init: KeyboardEventInit, target: Element = document.body) => fireEvent.keyDown(target, init)

  it('shows one tick per card and the total until a card is picked', () => {
    show()

    expect(document.querySelectorAll('[data-tick]')).toHaveLength(CARD_COUNT)
    expect(position()).toBe('9 cards')
  })

  it.each([
    { edgeStyle: undefined, isCurved: false },
    { edgeStyle: 'curved', isCurved: true },
  ] as const)('draws connections with edgeStyle $edgeStyle', ({ edgeStyle, isCurved }) => {
    show({ edgeStyle })

    const lines = [...document.querySelectorAll('.origin-top-left path[marker-end]')]
    expect(lines).not.toHaveLength(0)
    expect(lines.every((line) => line.getAttribute('d')?.includes(' C ') === isCurved)).toBe(true)
  })

  it('walks through cards with the arrow keys and moves the camera', () => {
    show()
    const start = world()

    key({ key: 'ArrowRight' })
    key({ key: 'ArrowRight' })
    key({ key: 'ArrowLeft' })
    settle()

    expect(position()).toBe('1/9')
    expect(currentNode()).toHaveTextContent('L1')
    expect(world()).not.toBe(start)
  })

  it('previews the tick under the pointer and picks it on release', () => {
    show({ defaultDiffEnabled: true, defaultBaseVersion: '1.0.0' })
    const rail = screen.getByRole('slider', { name: 'Cards' })

    fireEvent.pointerMove(rail, { clientX: 25, clientY: 2 })
    const preview = screen.getByTestId('card-preview')
    expect(preview).toHaveTextContent('Social login')
    expect(preview).toHaveTextContent('Added')
    fireEvent.pointerDown(rail, { clientX: 25, button: 0, pointerId: 1 })
    fireEvent.pointerMove(rail, { clientX: 5, pointerId: 1 })
    fireEvent.pointerUp(rail, { clientX: 5, pointerId: 1 })

    expect(position()).toBe('1/9')
  })

  it('picks nothing when a touch scrub is cancelled', () => {
    show()
    const rail = screen.getByRole('slider', { name: 'Cards' })

    fireEvent.pointerDown(rail, { clientX: 25, button: 0, pointerId: 1, pointerType: 'touch' })
    fireEvent.pointerCancel(rail, { pointerId: 1, pointerType: 'touch' })

    expect(position()).toBe('9 cards')
  })

  it('works as a slider for keyboards and screen readers', () => {
    show()
    const rail = screen.getByRole('slider', { name: 'Cards' })

    key({ key: 'End' }, rail)
    expect(rail).toHaveAttribute('aria-valuenow', '9')
    key({ key: 'ArrowLeft' }, rail)

    expect(rail).toHaveAttribute('aria-valuenow', '8')
    expect(rail).toHaveAttribute('aria-valuetext', expect.stringContaining('Order complete'))
  })

  it('dims everything but the picked card in focus mode and Escape restores the view', () => {
    show()
    const before = world()

    key({ key: 'f', code: 'KeyF' })
    expect(screen.getByRole('button', { name: 'Focus card' })).toHaveAttribute('aria-pressed', 'true')
    expect(dimmedNodes()).toHaveLength(CARD_COUNT - 1)
    settle()
    key({ key: 'Escape' })
    settle()

    expect(dimmedNodes()).toHaveLength(0)
    expect(world()).toBe(before)
  })

  it('ignores a second finger while the first one drags the canvas', () => {
    show()
    const stage = document.querySelector('main')!

    fireEvent.pointerDown(stage, { clientX: 100, clientY: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(stage, { clientX: 120, clientY: 100, pointerId: 1 })
    const dragged = world()
    fireEvent.pointerDown(stage, { clientX: 400, clientY: 400, button: 0, pointerId: 2 })
    fireEvent.pointerMove(stage, { clientX: 500, clientY: 500, pointerId: 2 })

    expect(world()).toBe(dragged)
  })

  it('forgets the picked card once a filter takes it off the canvas', async () => {
    const user = userEvent.setup()
    show()
    key({ key: 'ArrowRight' })

    await user.click(screen.getByRole('button', { name: /^Admin/ }))

    expect(position()).toBe('1 card')
    expect(screen.getByRole('button', { name: /^Location/ })).toHaveAccessibleName(/All Flows$/)
  })

  it('stops flying as soon as the user scrolls', () => {
    show()
    key({ key: 'ArrowRight' })
    advance(60)

    fireEvent.wheel(screen.getByRole('main'), { deltaY: 10 })
    const held = world()
    advance(200)

    expect(world()).toBe(held)
  })

  it('moves to a flow from the location menu', async () => {
    const user = userEvent.setup()
    show({ defaultDiffEnabled: true, defaultBaseVersion: '1.0.0' })

    await user.click(screen.getByRole('button', { name: /^Location/ }))
    const row = await screen.findByRole('menuitemradio', { name: /Checkout/ })
    expect(row).toHaveTextContent('3 cards · 1 added · 1 changed')
    await user.click(row)

    expect(screen.getByRole('button', { name: 'Location / Shopfront / Checkout' })).toBeInTheDocument()
  })

  it('switches the flow filter when the picked flow is not on the canvas', async () => {
    const user = userEvent.setup()
    const onLinkStateChange = vi.fn()
    show({ defaultFlowId: 'login', onLinkStateChange })

    await user.click(screen.getByRole('button', { name: /^Location/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: /Checkout/ }))

    expect(onLinkStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ flowId: 'checkout' }))
    expect(position()).toBe('3 cards')
  })

  it('picks a zoom level from the menu', async () => {
    const user = userEvent.setup()
    show()

    await user.click(screen.getByRole('button', { name: /^Zoom level/ }))
    await user.click(await screen.findByRole('menuitemradio', { name: '50%' }))
    settle()

    expect(world()).toMatch(/scale\(0\.5\)$/)
  })

  it('leaves the keyboard alone while the detail drawer is open', () => {
    show({ defaultSelectedCardId: 'payment' })
    const dialog = screen.getByRole('dialog', { name: 'Payment details' })
    expect(position()).toBe('7/9')

    key({ key: 'ArrowRight' })
    key({ key: 'f', code: 'KeyF' }, within(dialog).getAllByRole('button')[0])

    expect(position()).toBe('7/9')
    expect(dimmedNodes()).toHaveLength(0)
  })

  it('can turn the shortcuts off for embedded viewers', () => {
    show({ keyboardShortcuts: false })

    key({ key: 'ArrowRight' })

    expect(position()).toBe('9 cards')
  })

  it('puts removed cards on the canvas only while diff is on', async () => {
    const user = userEvent.setup()
    const withRemoval = structuredClone(doc)
    const snapshot = withRemoval.versions.find((entry) => entry.version === '1.0.0')?.snapshot
    if (typeof snapshot === 'object') snapshot.flows[0]?.cards.push({ id: 'gone', code: 'L9', title: 'Retired' })
    render(<FeatureMapViewer document={withRemoval} defaultBaseVersion="1.0.0" />)
    expect(document.querySelector('[data-tick="removed"]')).toBeNull()

    await user.click(screen.getByRole('switch', { name: 'Toggle diff mode' }))

    expect(document.querySelectorAll('[data-tick="removed"]')).toHaveLength(1)
    expect(position()).toBe('10 cards')
  })
})
