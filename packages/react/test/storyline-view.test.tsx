// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { applyViewerLink, parseViewerLink, toViewerDefaults, type ViewerLinkState } from '../src/model/deep-link'
import { installBrowserShims } from './browser-shims'

const LOGIN_STORY = ['login-form', 'login-error']

describe('storyline', () => {
  let doc: Awaited<ReturnType<typeof loadFeatureMap>>
  let link: ViewerLinkState | null = null

  beforeAll(async () => {
    installBrowserShims()
    doc = await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))
  })

  beforeEach(() => {
    link = null
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  const show = (props: Partial<FeatureMapViewerProps> = {}) =>
    render(<FeatureMapViewer document={doc} onLinkStateChange={(state) => (link = state)} {...props} />)
  const tray = () => screen.getByRole('region', { name: 'Storyline' })
  const steps = () => within(tray()).queryAllByRole('listitem').map((item) => item.textContent)
  const toggle = () => screen.getByRole('button', { name: 'Storyline' })
  const cards = () => [...document.querySelectorAll<HTMLElement>('[data-canvas-node], [data-slot="card"][role="button"]')]
  const cardNamed = (title: string) => cards().find((card) => card.textContent?.includes(title))!
  const titleOf = (id: string) => doc.flows.flatMap((flow) => flow.cards).find((card) => card.id === id)!.title

  it.each(['canvas', 'list'] as const)('picks cards in order instead of opening them: %s', (defaultView) => {
    show({ defaultView })
    fireEvent.click(toggle())
    const [first, second] = cards()

    fireEvent.click(second!)
    fireEvent.click(first!)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(steps()).toHaveLength(2)
    expect(second!.closest('[data-card-id], [data-canvas-node]')!.querySelector('[data-story-number]')).toHaveTextContent('1')
    expect(first).toHaveAttribute('aria-pressed', 'true')
  })

  it('takes a card out when it is picked again', () => {
    show({ defaultStory: LOGIN_STORY })

    fireEvent.click(cardNamed(titleOf(LOGIN_STORY[0]!)))

    expect(link?.story).toEqual([LOGIN_STORY[1]])
  })

  it.each(['shift', 'button'])('adds every card on the way: %s', (way) => {
    const flow = doc.flows.find(({ edges }) => edges.some((edge) => edges.some((next) => next.from === edge.to)))!
    const middle = flow.edges.find((edge) => flow.edges.some((next) => next.from === edge.to))!
    const end = flow.edges.find((edge) => edge.from === middle.to)!.to
    show({ defaultStory: [middle.from] })

    if (way === 'button') fireEvent.click(screen.getByRole('button', { name: 'Add path to next card' }))
    fireEvent.click(cardNamed(titleOf(end)), { shiftKey: way === 'shift' })

    expect(link?.story?.at(0)).toBe(middle.from)
    expect(link?.story?.at(-1)).toBe(end)
    expect(link?.story?.length).toBeGreaterThanOrEqual(2)
  })

  it('disarms the path button when the storyline is cleared', () => {
    show({ defaultStory: LOGIN_STORY })
    fireEvent.click(screen.getByRole('button', { name: 'Add path to next card' }))

    fireEvent.click(screen.getByRole('button', { name: 'Clear storyline' }))

    expect(screen.getByRole('button', { name: 'Add path to next card' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('stays open and keeps its announcement when the host feeds the link back in', () => {
    function Host() {
      const [state, setState] = useState<ViewerLinkState | null>(null)
      return <FeatureMapViewer document={doc} {...(state && toViewerDefaults(state))} onLinkStateChange={setState} />
    }
    render(<Host />)
    fireEvent.click(toggle())

    fireEvent.click(cards()[0]!)
    expect(tray()).toHaveTextContent('Added 1, 1 in storyline')

    fireEvent.click(screen.getByRole('button', { name: 'Clear storyline' }))
    expect(tray()).toHaveTextContent('Pick cards in order')
  })

  it('opens and closes the preview when the host changes only that', async () => {
    const view = show({ defaultStory: LOGIN_STORY })

    await act(async () => view.rerender(<FeatureMapViewer document={doc} defaultStory={LOGIN_STORY} defaultStoryOpen />))

    expect(screen.getByRole('dialog', { name: 'Storyline preview' })).toBeInTheDocument()
  })

  it('reorders with the arrow keys and removes with ×', () => {
    show({ defaultStory: LOGIN_STORY })
    const first = within(tray()).getAllByRole('button', { name: /^Reorder/ })[0]!

    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(link?.story).toEqual([...LOGIN_STORY].reverse())

    fireEvent.click(screen.getByRole('button', { name: `Remove ${titleOf(LOGIN_STORY[1]!)}` }))
    expect(link?.story).toEqual([LOGIN_STORY[0]])
  })

  it('still opens the details while picking, and picks from there', () => {
    show({ defaultStory: LOGIN_STORY })

    fireEvent.click(screen.getByRole('button', { name: `Details of ${titleOf(LOGIN_STORY[0]!)}` }))
    const inStory = within(screen.getByRole('dialog')).getByRole('button', { name: 'In storyline' })
    expect(inStory).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(inStory)

    expect(link?.story).toEqual([LOGIN_STORY[1]])
  })

  it('moves the canvas to a picked card without opening it', () => {
    show({ defaultStory: LOGIN_STORY })

    fireEvent.click(within(tray()).getAllByRole('button', { name: /^Reorder/ })[1]!)

    expect(document.querySelector('[data-canvas-node][aria-current="true"]')).toHaveTextContent(titleOf(LOGIN_STORY[1]!))
    expect(link?.cardId).toBeNull()
  })

  it('keeps the picks when the tray is closed and reopened with S', () => {
    show({ defaultStory: LOGIN_STORY })

    fireEvent.keyDown(document.body, { key: 's', code: 'KeyS' })
    expect(screen.queryByRole('region', { name: 'Storyline' })).not.toBeInTheDocument()
    expect(link?.story).toEqual(LOGIN_STORY)

    fireEvent.keyDown(document.body, { key: 's', code: 'KeyS' })
    expect(steps()).toHaveLength(2)
  })

  it('opens the preview, reports it in the link and asks for the PNG on a local address', async () => {
    show({ defaultStory: LOGIN_STORY })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    })
    const preview = screen.getByRole('dialog', { name: 'Storyline preview' })

    expect(link?.isStoryOpen).toBe(true)
    expect(within(preview).getByRole('img').getAttribute('aria-label')).toContain(`1. ${titleOf(LOGIN_STORY[0]!)}`)
    expect(within(preview).getByRole('button', { name: 'Copy Markdown' })).toBeDisabled()
    expect(preview).toHaveTextContent('Use the PNG.')
  })

  it('offers before / after only while diff is on', async () => {
    const changed = ['login-form', 'login-error', ...doc.flows.flatMap((flow) => flow.cards.map(({ id }) => id))]
    await act(async () => {
      show({ defaultStory: [...new Set(changed)], defaultStoryOpen: true, defaultDiffEnabled: true })
    })
    expect(screen.getByRole('switch', { name: 'Before / after' })).toBeInTheDocument()
    cleanup()

    await act(async () => {
      show({ defaultStory: [...new Set(changed)], defaultStoryOpen: true })
    })
    expect(screen.queryByRole('switch', { name: 'Before / after' })).not.toBeInTheDocument()
  })

  it('renders on a server with a shared storyline open', () => {
    vi.stubGlobal('window', undefined)
    vi.stubGlobal('document', undefined)
    try {
      expect(renderToString(<FeatureMapViewer document={doc} defaultStory={LOGIN_STORY} defaultStoryOpen />)).toContain(
        'Storyline',
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('travels in the link and drops cards that do not exist', () => {
    const state: ViewerLinkState = {
      flowId: 'all',
      cardId: null,
      view: 'canvas',
      version: doc.meta.currentVersion,
      diffBase: null,
      story: [...LOGIN_STORY].reverse(),
      isStoryOpen: true,
    }
    const url = applyViewerLink('https://example.com/?dataset=shop&story=old', state, doc)

    expect(parseViewerLink(new URL(url).search, doc)).toEqual(state)
    expect(new URL(url).searchParams.get('v')).toBe(doc.meta.currentVersion)
    expect(parseViewerLink('?story=missing', doc).story).toBeUndefined()
    expect(toViewerDefaults(state)).toMatchObject({ defaultStory: state.story, defaultStoryOpen: true })
  })
})
