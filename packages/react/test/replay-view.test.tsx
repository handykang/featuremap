// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { createReplayPlayer } from '../src/lib/hooks/use-replay-player'
import { lastShowableTime } from '../src/lib/hooks/use-replay-video'
import { applyViewerLink, parseViewerLink, toViewerDefaults } from '../src/model/deep-link'
import { installBrowserShims } from './browser-shims'
import { makeReplayDocument, REPLAY } from './replay-fixture'

const doc = makeReplayDocument()

beforeAll(() => installBrowserShims())
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const show = (props: Partial<FeatureMapViewerProps> = {}) => render(<FeatureMapViewer document={doc} {...props} />)
const advance = (milliseconds: number) => act(() => vi.advanceTimersByTime(milliseconds))
const key = (init: KeyboardEventInit) => fireEvent.keyDown(document.body, init)
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Replay' }))
const step = () => screen.getByTestId('replay-step').textContent
const currentCard = () => document.querySelector('[data-canvas-node][aria-current="true"]')
const world = () => document.querySelector<HTMLElement>('.origin-top-left')!.style.transform

describe('replay on the map', () => {
  it('offers no replay on a map without one', () => {
    show({ document: makeReplayDocument([]) })

    expect(screen.queryByRole('button', { name: 'Replay' })).not.toBeInTheDocument()
  })

  it('plays from the first card to the last and stops', () => {
    show()

    open()
    advance(1500)
    expect(step()).toBe('1/3')
    expect(currentCard()).toHaveTextContent('Login')
    advance(20_000)

    expect(step()).toBe('3/3')
    expect(currentCard()).toHaveTextContent('Home')
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('pauses, moves between steps and closes with the keyboard', () => {
    show()
    const before = world()
    open()

    key({ key: ' ' })
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    key({ key: 'ArrowRight' })
    expect(step()).toBe('2/3')
    key({ key: 'Escape' })

    expect(screen.queryByTestId('replay-step')).not.toBeInTheDocument()
    expect(world()).toBe(before)
  })

  it('comes back to the same place on a phone, where the replay turns the map', () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(390)
    const [flow] = doc.flows
    const cards = flow!.cards.map((card, index) => ({ ...card, position: { col: index * 4, row: 0 } }))
    show({ document: { ...doc, flows: [{ ...flow!, cards }] } })
    for (let step = 0; step < 3; step++) key({ key: 'ArrowRight' })
    advance(2000)
    const before = world()

    open()
    advance(1500)
    expect(world()).not.toBe(before)
    key({ key: 'Escape' })

    expect(world()).toBe(before)
  })

  it('fades cards by how close they are to the replayed route', () => {
    show()
    open()

    const fades = [...document.querySelectorAll('[data-canvas-node]')].map((node) => /--fm-replay-\w+/.exec(node.className)?.[0] ?? null)

    expect(fades).toEqual([null, '--fm-replay-stops', '--fm-replay-others'])
  })

  it('shows what is typed in the title bar, off the recorded screen', () => {
    show()
    open()
    key({ key: ' ' })

    fireEvent.click(screen.getByRole('button', { name: '2. Write a name' }))
    key({ key: ' ' })
    advance(1500)

    const input = screen.getByTestId('replay-input')
    expect(input.textContent).toMatch(/^가/)
    expect(input.parentElement).toHaveTextContent('Login')
    expect(document.querySelector('[data-replay-pointer]')).not.toContainElement(input)
  })

  it('leaves the camera to the person who drags the map until the next step', () => {
    show()
    open()
    advance(4000)
    const stage = document.querySelector('main')!

    fireEvent.pointerDown(stage, { clientX: 10, clientY: 10, button: 0, pointerId: 1 })
    fireEvent.pointerMove(stage, { clientX: 90, clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(stage, { clientX: 90, clientY: 10, pointerId: 1 })
    const dragged = world()
    advance(300)
    expect(world()).toBe(dragged)
    key({ key: 'ArrowRight' })
    advance(1500)

    expect(world()).not.toBe(dragged)
  })

  it('closes when the chosen flow does not have its cards', () => {
    const help = { id: 'help', title: 'Help desk', cards: [{ id: 'faq', title: 'Questions', conditions: {}, views: {} }], edges: [] }
    show({ document: { ...doc, flows: [...doc.flows, help] } as typeof doc })
    open()

    fireEvent.click(screen.getByRole('button', { name: /Help desk/ }))

    expect(screen.queryByTestId('replay-step')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replay' })).toBeInTheDocument()
  })

  it('shows only the map while presenting and does not play by itself', () => {
    show({ isPresenting: true, defaultReplayId: REPLAY.id })
    advance(3000)

    expect(step()).toBe('1/3')
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Play|Pause|Close replay/ })).not.toBeInTheDocument()
  })

  it('opens from a link and puts the replay in the link', () => {
    const state = parseViewerLink('?replay=checkout', doc)

    expect(toViewerDefaults(state).defaultReplayId).toBe('checkout')
    expect(applyViewerLink('https://map.test/?x=1', state, doc)).toBe('https://map.test/?x=1&replay=checkout')
    expect(parseViewerLink('?replay=gone', doc).replayId).toBeUndefined()
  })
})

describe('replay player', () => {
  it('runs at the chosen speed and restarts from the end', () => {
    const player = createReplayPlayer(4)
    player.subscribe(() => undefined)

    player.setSpeed(2)
    player.play()
    advance(1000)
    expect(player.get().time).toBeGreaterThan(1.8)
    advance(2000)
    expect(player.get()).toMatchObject({ time: 4, isPlaying: false })
    player.toggle()

    expect(player.get()).toMatchObject({ time: 0, isPlaying: true })
  })

  it.each([
    [15.52, 15.5, 15.46],
    [3, 15.5, 3],
    [3, Number.NaN, 3],
  ])('asks a video for a frame it has: %s of %s', (time, length, expected) => {
    expect(lastShowableTime(time, length)).toBeCloseTo(expected)
  })
})
