// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CanvasView } from '../src/components/CanvasView'
import { cardKey } from '../src/model/versions'
import { installBrowserShims } from './browser-shims'

const STAGE = { width: 1200, height: 800 }

function stageTransform(element: Element) {
  const stage = element.closest<HTMLElement>('.origin-top-left')
  const match = stage?.style.transform.match(/translate\((.+)px, (.+)px\) scale\((.+)\)/)
  return match ? { x: Number(match[1]), y: Number(match[2]), zoom: Number(match[3]) } : null
}

function minimapState() {
  const box = (element: HTMLElement) =>
    ['left', 'top', 'width', 'height'].map((key) =>
      parseFloat(element.style.getPropertyValue(key)),
    ) as [number, number, number, number]
  const viewport = screen.getByTestId('minimap-viewport')
  const cards = [...screen.getByTestId('canvas-minimap').children].filter((el) => el !== viewport)
  return { viewport: box(viewport), cards: cards.map((el) => box(el as HTMLElement)) }
}

describe('CanvasView', () => {
  let doc: Awaited<ReturnType<typeof loadFeatureMap>>

  beforeAll(async () => {
    installBrowserShims()
    doc = await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))
  })

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(STAGE.width)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(STAGE.height)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const t = stageTransform(this)
      return t ? new DOMRect(t.x, t.y, 60 * t.zoom, 24 * t.zoom) : new DOMRect(0, 0, 154, 72)
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  function renderCanvas() {
    const flow = doc.flows[0]!
    const card = flow.cards[0]!
    render(
      <CanvasView
        meta={doc.meta}
        flows={[flow]}
        allFlows={[flow]}
        selectedFlowId="all"
        selectedCardId={null}
        isDiffEnabled
        diffSummary={{ cards: { added: 1, changed: 0, removed: 0 } } as never}
        cardChangesByKey={new Map([[cardKey(flow.id, card.id), { type: 'added' }]]) as never}
        flowChangesById={new Map()}
        edgeChangesByKey={new Map()}
        areShortcutsEnabled
        edgeStyle="orthogonal"
        onSelectFlow={() => {}}
        onSelectCard={() => {}}
      />,
    )
  }

  it('never offsets a diff badge from its card while panning or zooming', async () => {
    renderCanvas()
    const label = document.querySelector('[data-badge-label]')!
    const badge = label.parentElement!.parentElement!
    const seen = new Set<string>()
    const steps = [
      () => fireEvent.wheel(screen.getByRole('main'), { deltaX: 200, deltaY: 300 }),
      () => fireEvent.click(screen.getByLabelText('Zoom out')),
      () => fireEvent.click(screen.getByLabelText('Fit canvas')),
    ]
    for (const step of steps) {
      step()
      for (let frame = 0; frame < 4; frame++) {
        await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
        seen.add(badge.style.transform)
      }
    }
    expect([...seen].filter((value) => value !== '' && value !== 'none')).toEqual([])
  })

  const panBy = (deltaX: number, deltaY = 0) => fireEvent.wheel(screen.getByRole('main'), { deltaX, deltaY })
  const zoomIn = () => fireEvent.click(screen.getByLabelText('Zoom in'))
  const openMinimap = () => fireEvent.click(screen.getByRole('button', { name: 'Open the minimap' }))

  it('leaves the minimap out while every card is in view', () => {
    renderCanvas()

    expect(screen.queryByTestId('canvas-minimap')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open the minimap' })).not.toBeInTheDocument()
  })

  it('shows the minimap away from cards and folds it as soon as it would cover one', () => {
    renderCanvas()
    panBy(3000)
    expect(screen.getByTestId('canvas-minimap')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Fit canvas'))
    for (let i = 0; i < 6; i++) zoomIn()
    const firstCard = document.querySelector<HTMLElement>('[data-canvas-node]')!
    const at = stageTransform(firstCard)!
    panBy((at.x + parseFloat(firstCard.style.left) * at.zoom - (STAGE.width - 200)) / 0.65, (at.y + parseFloat(firstCard.style.top) * at.zoom - (STAGE.height - 200)) / 0.65)

    expect(screen.queryByTestId('canvas-minimap')).not.toBeInTheDocument()
    openMinimap()
    expect(screen.getByTestId('canvas-minimap')).toBeInTheDocument()
    const foldButton = screen.getByRole('button', { name: 'Fold the minimap' })
    expect(foldButton).toHaveFocus()
    fireEvent.click(foldButton)
    expect(screen.getByRole('button', { name: 'Open the minimap' })).toHaveFocus()
  })

  it('rescales the overview when the viewport is larger than the content', () => {
    renderCanvas()
    panBy(3000)
    const before = minimapState()
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByLabelText('Zoom out'))
    const zoomedOut = minimapState()
    expect(zoomedOut.cards[0]![2]).toBeLessThan(before.cards[0]![2])

    fireEvent.wheel(screen.getByRole('main'), { deltaX: 600, deltaY: 0 })
    expect(minimapState()).not.toEqual(zoomedOut)
  })

  it('drags the overview rectangle from where it was grabbed without jumping', () => {
    renderCanvas()
    panBy(-700)
    const node = document.querySelector('[data-canvas-node]')!
    const minimap = screen.getByTestId('canvas-minimap')
    const start = stageTransform(node)!
    fireEvent.pointerDown(minimap, { button: 0, clientX: 60, clientY: 30, pointerId: 1 })
    expect(stageTransform(node)).toEqual(start)
    fireEvent.pointerMove(minimap, { clientX: 70, clientY: 30, pointerId: 1 })
    expect(stageTransform(node)!.x).toBeLessThan(start.x)
    expect(stageTransform(node)!.y).toBeCloseTo(start.y)
  })

  it('blocks the browser pinch zoom and keeps the point under the cursor in place', () => {
    renderCanvas()
    const node = document.querySelector('[data-canvas-node]')!
    const before = stageTransform(node)!
    const cursor = { x: 500, y: 300 }

    const notPrevented = fireEvent.wheel(screen.getByRole('main'), {
      ctrlKey: true,
      deltaY: -10,
      clientX: cursor.x,
      clientY: cursor.y,
    })

    const after = stageTransform(node)!
    expect(notPrevented).toBe(false)
    expect(after.zoom).toBeGreaterThan(before.zoom)
    expect((cursor.x - after.x) / after.zoom).toBeCloseTo((cursor.x - before.x) / before.zoom)
    expect((cursor.y - after.y) / after.zoom).toBeCloseTo((cursor.y - before.y) / before.zoom)
  })

  it('shows only who and where while a card is hovered and hides it on leave', () => {
    renderCanvas()
    const node = document.querySelector('[data-canvas-node]')!
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.pointerEnter(node)
    const popover = screen.getByRole('tooltip')
    expect([...popover.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual(['Who 누가', 'Where 어디서'])
    expect(node).toHaveAttribute('aria-describedby', popover.id)

    fireEvent.pointerLeave(node)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
