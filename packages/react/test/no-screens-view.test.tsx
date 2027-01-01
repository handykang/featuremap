// @vitest-environment jsdom
import { FeatureMapDocumentSchema } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { FeatureMapViewer } from '../src/components/FeatureMapViewer'
import { installBrowserShims } from './browser-shims'

const mapWith = (cards: object[], ...others: object[]) =>
  FeatureMapDocumentSchema.parse({
    schemaVersion: '1.0',
    meta: { name: 'Shop', lang: 'en', currentVersion: '1.0.0', frame: 'desktop', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
    flows: [{ id: 'join', title: 'Join', cards, edges: [] }, ...others],
    versions: [{ version: '1.0.0' }],
  })

const WELCOME = { id: 'welcome', title: 'Welcome', position: { col: 0, row: 0 } }

beforeAll(() => installBrowserShims())
beforeEach(() => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('says there are no screens yet on the canvas of an empty map', () => {
  render(<FeatureMapViewer document={mapWith([])} defaultView="canvas" />)

  expect(screen.getByText('No screens yet')).toBeVisible()
  expect(screen.queryByText('No screens match the active filters')).toBeNull()
})

it('does not blame a filter when the chosen flow has no screens', () => {
  const settings = { id: 'settings', title: 'Settings', cards: [], edges: [] }

  render(<FeatureMapViewer document={mapWith([WELCOME], settings)} defaultView="canvas" defaultFlowId="settings" />)

  expect(screen.getByText('No screens yet')).toBeVisible()
  expect(screen.queryByText('No screens match the active filters')).toBeNull()
})

it('says nothing once the map has a screen', () => {
  render(<FeatureMapViewer document={mapWith([WELCOME])} defaultView="canvas" />)

  expect(document.querySelector('[data-no-screens]')).toBeNull()
  expect(document.querySelectorAll('[data-canvas-node]')).toHaveLength(1)
})

it('still draws the cards while the canvas has no size, as in a hidden tab', () => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(0)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(0)

  render(<FeatureMapViewer document={mapWith([WELCOME])} defaultView="canvas" />)

  expect(document.querySelectorAll('[data-canvas-node]')).toHaveLength(1)
})
