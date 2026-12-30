// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { FeatureMapViewer } from '../src/components/FeatureMapViewer'
import { installBrowserShims } from './browser-shims'

const multiFileDir = path.resolve(process.cwd(), 'examples/multi-file')

describe('FeatureMapViewer', () => {
  let doc: Awaited<ReturnType<typeof loadFeatureMap>>

  beforeAll(async () => {
    installBrowserShims()
    doc = await loadFeatureMap(multiFileDir)
  })

  afterEach(() => {
    cleanup()
    document.documentElement.classList.remove('dark')
    vi.restoreAllMocks()
  })

  it('renders list view with version controls and toggles diff counts on', async () => {
    const user = userEvent.setup()
    render(
      <FeatureMapViewer
        document={doc}
        defaultFlowId="checkout"
        defaultView="list"
        now={new Date(Date.UTC(2026, 11, 22))}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Checkout' })).toBeInTheDocument()
    const diffSwitch = screen.getByRole('switch', { name: 'Toggle diff mode' })
    expect(diffSwitch).toHaveAttribute('aria-checked', 'false')

    await user.click(diffSwitch)

    expect(diffSwitch).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('+2 Added')).toBeInTheDocument()
    expect(screen.getByText('~3 Changed')).toBeInTheDocument()
  })

  it('keeps the logo a plain label unless a link is given', async () => {
    const user = userEvent.setup()
    render(<FeatureMapViewer document={doc} />)
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))

    expect(screen.getAllByTestId('brand')).toHaveLength(1)
    expect(screen.getByTestId('brand').closest('a')).toBeNull()
  })

  it('links the logo in the top bar and in the phone sidebar', async () => {
    const user = userEvent.setup()
    render(<FeatureMapViewer document={doc} brandLink={{ href: '../ko/', label: 'featuremap home' }} />)
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))

    const sidebar = within(screen.getByRole('dialog', { name: 'Sidebar' }))
    expect(sidebar.getByRole('link', { name: 'featuremap home' })).toHaveAttribute('href', '../ko/')
    expect(screen.getAllByTestId('brand').map((logo) => logo.getAttribute('href'))).toEqual(['../ko/', '../ko/'])
  })

  it('lists timeline versions without their summary text', () => {
    render(<FeatureMapViewer document={doc} defaultFlowId="checkout" />)

    expect(screen.getAllByText('v1.2.0').length).toBeGreaterThan(0)
    expect(screen.queryByText('Added social login and payment sheet.')).not.toBeInTheDocument()
    expect(screen.queryByText('Login, catalog and checkout.')).not.toBeInTheDocument()
  })

  it('reports link state whenever flow, view or diff changes', async () => {
    const user = userEvent.setup()
    const onLinkStateChange = vi.fn()
    render(<FeatureMapViewer document={doc} defaultFlowId="checkout" onLinkStateChange={onLinkStateChange} />)

    expect(onLinkStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'canvas' }))
    await user.click(screen.getByRole('tab', { name: 'List' }))
    await user.click(screen.getByRole('switch', { name: 'Toggle diff mode' }))

    expect(onLinkStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ flowId: 'checkout', view: 'list', diffBase: expect.any(String) }),
    )
  })

  it('shows diff badges only while diff is on', async () => {
    const user = userEvent.setup()
    render(<FeatureMapViewer document={doc} />)
    expect(document.querySelectorAll('[data-badge-label]')).toHaveLength(0)

    await user.click(screen.getByRole('switch', { name: 'Toggle diff mode' }))

    expect(document.querySelectorAll('[data-badge-label]').length).toBeGreaterThan(0)
  })

  it('falls back to defaults for an unknown card and flow id', () => {
    render(<FeatureMapViewer document={doc} defaultFlowId="all" defaultSelectedCardId="missing" />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('copies the share url built from the current state', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    render(<FeatureMapViewer document={doc} defaultFlowId="checkout" buildShareUrl={(state) => `https://x.dev/?flow=${state.flowId}`} />)

    await user.click(screen.getByRole('button', { name: 'Copy link' }))

    expect(writeText).toHaveBeenCalledWith('https://x.dev/?flow=checkout')
  })

  it('switches between list view and canvas view with zoom controls', async () => {
    const user = userEvent.setup()
    render(
      <FeatureMapViewer
        document={doc}
        defaultView="list"
        now={new Date(Date.UTC(2026, 11, 22))}
      />,
    )

    await user.click(screen.getByRole('tab', { name: 'Canvas' }))

    expect(screen.getByRole('button', { name: 'Fit canvas' })).toBeInTheDocument()
    expect(screen.getByText('92%')).toBeInTheDocument()
  })

  it('renders resolved screenshots as canvas node thumbnails', async () => {
    const withImage = structuredClone(doc)
    const firstCard = withImage.flows[0]?.cards[0]
    const webKey = withImage.meta.columns.find((column) => column.kind === 'web')?.key ?? ''
    if (firstCard) firstCard.views = { ...firstCard.views, [webKey]: { path: '/x', image: 'shots/a.webp' } }
    render(
      <FeatureMapViewer
        document={withImage}
        defaultView="canvas"
        resolveImageUrl={(imagePath) => `/base/${imagePath}`}
        now={new Date(Date.UTC(2026, 11, 22))}
      />,
    )

    const thumbnail = await screen.findByAltText(`${firstCard?.title} screenshot`)

    expect(thumbnail).toHaveAttribute('src', '/base/shots/a.webp')
  })

  it('opens detail drawer with 5W1H, before/after slider and copy button', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(
      <FeatureMapViewer
        document={doc}
        defaultDiffEnabled
        defaultTargetVersion="1.2.0"
        defaultBaseVersion="1.0.0"
        defaultSelectedCardId="payment"
        now={new Date(Date.UTC(2026, 11, 22))}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: 'Payment details' })
    expect(within(dialog).getByText('Before / After Compare')).toBeInTheDocument()
    for (const label of ['Who', 'When', 'Where', 'What', 'Why', 'How']) {
      expect(within(dialog).getByText(label)).toBeInTheDocument()
    }
    expect(within(dialog).getByText('If Blocked')).toBeInTheDocument()
    expect(within(dialog).getByRole('slider')).toBeInTheDocument()
    // Collapsible measures its inner box only, so padding on the outer box clips the last row.
    expect(dialog.querySelector('[data-slot="collapsible-content"]')?.className).not.toMatch(/(^|\s)p[ytb]?-/)

    await user.click(within(dialog).getByRole('button', { name: /Copy Agent Context/i }))
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0]?.[0]).toContain('# Shopfront — K2 · Payment')
  })

  it('says so when condition fields are omitted on a card', () => {
    render(
      <FeatureMapViewer
        document={doc}
        defaultSelectedCardId="admin-order-list"
        now={new Date(Date.UTC(2026, 11, 22))}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: 'Order list details' })
    expect(within(dialog).getAllByText('Not verified').length).toBeGreaterThanOrEqual(3)
  })

  it('toggles light and dark theme class on document root', async () => {
    const user = userEvent.setup()
    render(
      <FeatureMapViewer
        document={doc}
        defaultTheme="light"
        now={new Date(Date.UTC(2026, 11, 22))}
      />,
    )

    const toggle = await screen.findByRole('button', { name: 'Switch to dark mode' })
    await user.click(toggle)

    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('opens command palette and jumps directly to a selected screen drawer', async () => {
    const user = userEvent.setup()
    render(
      <FeatureMapViewer
        document={doc}
        defaultFlowId="login"
        now={new Date(Date.UTC(2026, 11, 22))}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Search/i }))
    const input = await screen.findByPlaceholderText(/Search screen code/i)
    await user.type(input, 'K3')
    await user.click(await screen.findByText('K3 · Order complete'))

    expect(screen.getByRole('dialog', { name: 'Order complete details' })).toBeInTheDocument()
  })
})

describe('dropdown portal + minimap viewport', () => {
  let doc: Awaited<ReturnType<typeof loadFeatureMap>>

  beforeAll(async () => {
    installBrowserShims()
    doc = await loadFeatureMap(multiFileDir)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    document.documentElement.classList.remove('dark')
  })

  it('renders the version listbox in document.body, outside the overflow-hidden header', async () => {
    const user = userEvent.setup()
    render(<FeatureMapViewer document={doc} now={new Date(Date.UTC(2026, 11, 22))} />)

    await user.click(document.querySelector('button[aria-haspopup="listbox"]') as HTMLElement)

    const listbox = await screen.findByRole('listbox')
    expect(listbox.closest('header')).toBeNull()
    expect(listbox.parentElement).toBe(document.body)
    expect(listbox).toHaveClass('fixed')
    const options = within(listbox).getAllByRole('option')
    expect(options.length).toBeGreaterThan(0)

    await user.click(options[0] as HTMLElement)
    expect(screen.queryByRole('listbox', { hidden: false })).toBeNull()
  })

  it('renders the viewport rectangle inside the canvas overview minimap', () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
    render(
      <FeatureMapViewer
        document={doc}
        defaultView="canvas"
        now={new Date(Date.UTC(2026, 11, 22))}
      />,
    )
    fireEvent.wheel(document.querySelector('[data-canvas-node]')!, { deltaX: 9000 })
    const rect = screen.getByTestId('minimap-viewport')
    expect(screen.getByTestId('canvas-minimap')).toContainElement(rect)
    expect(rect.style.width).not.toBe('')
  })
})

describe('chulgang sample dataset', () => {
  it('loads the guest-public flow with real screenshots, labelled edges and a 2.0.0 → 2.1.0 diff', async () => {
    const chulgang = await loadFeatureMap(path.resolve(process.cwd(), 'examples/chulgang'))
    expect(chulgang.meta.name).toBe('출강이오 (Chulgang)')
    expect(chulgang.flows).toHaveLength(1)
    const cards = chulgang.flows.flatMap((flow) => flow.cards)
    expect(cards).toHaveLength(8)
    expect(cards.every((card) => card.views?.web?.image && card.views?.mobile?.image)).toBe(true)
    const edges = chulgang.flows.flatMap((flow) => flow.edges)
    expect(edges.every((edge) => Boolean(edge.label))).toBe(true)
    expect(edges.filter((edge) => edge.from === 'home-hero')).toHaveLength(4)
    expect(chulgang.versions.map((entry) => entry.version)).toEqual(['2.0.0', '2.1.0'])
  })
})
