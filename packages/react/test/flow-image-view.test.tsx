// @vitest-environment jsdom
import { FeatureMapDocumentSchema } from '@featuremap/schema'
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { FeatureMapViewer, type FeatureMapViewerProps } from '../src/components/FeatureMapViewer'
import { drawFlowImage, FlowTooLargeError } from '../src/lib/flow-image'
import { installBrowserShims } from './browser-shims'

vi.mock('../src/lib/flow-image', async (importOriginal) => ({ ...(await importOriginal<object>()), drawFlowImage: vi.fn() }))

const doc = FeatureMapDocumentSchema.parse({
  schemaVersion: '1.0',
  meta: { name: 'Shop', lang: 'en', currentVersion: '1.0.0', frame: 'desktop', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
  versions: [],
  flows: [
    { id: 'browse', title: 'Browse', cards: [{ id: 'list', title: 'List' }], edges: [] },
    { id: 'buy', title: 'Buy: now?', cards: [{ id: 'cart', title: 'Cart' }, { id: 'paid', title: 'Paid' }], edges: [{ from: 'cart', to: 'paid' }] },
  ],
})
const PNG = { png: new Blob(['png'], { type: 'image/png' }), unreadableCount: 0 }
const downloads: string[] = []

beforeAll(() => installBrowserShims())
beforeEach(() => {
  downloads.length = 0
  window.localStorage.clear()
  vi.mocked(drawFlowImage).mockResolvedValue(PNG)
  URL.createObjectURL = () => 'blob:flow'
  URL.revokeObjectURL = () => {}
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const show = (props: Partial<FeatureMapViewerProps> = {}) => render(<FeatureMapViewer document={doc} {...props} />)
const openMenu = async () => userEvent.click(screen.getByRole('button', { name: 'Image of Buy: now?' }))
const save = async () => {
  await openMenu()
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Save PNG' }))
}

it('has a button on the box of every flow', () => {
  show()

  expect(screen.getAllByRole('button', { name: /^Image of / }).map(({ dataset }) => dataset.flowImage)).toEqual(['browse', 'buy'])
})

it.each<[string, Partial<FeatureMapViewerProps>]>([
  ['in reader mode', { isReader: true }],
  ['while a video is made', { isPresenting: true }],
])('has no button %s', (_name, props) => {
  show(props)

  expect(screen.queryByRole('button', { name: /^Image of / })).not.toBeInTheDocument()
})

it('saves only that flow, without the parts for moving and choosing cards', async () => {
  let drawn: string[] = []
  let controls = -1
  vi.mocked(drawFlowImage).mockImplementation(async (world) => {
    drawn = [...world.querySelectorAll<HTMLElement>('[data-item]')].map(({ dataset }) => dataset.item!)
    controls = world.querySelectorAll('[data-grip], [data-flow-image], [data-used-in], [aria-current], [data-moved-mark]').length
    return PNG
  })
  show({ defaultSelectedCardId: 'cart' })

  await save()

  await waitFor(() => expect(downloads).toEqual(['Shop-Buy-now.png']))
  expect({ drawn, controls }).toEqual({ drawn: ['cart', 'paid'], controls: 0 })
  expect(await screen.findByText('Saved to downloads')).toBeInTheDocument()
  expect(document.querySelector('[data-flow-image-sheet]')).not.toBeInTheDocument()
})

it.each([
  ['too large', new FlowTooLargeError({ width: 1, height: 1 }), /^This flow is too large/],
  ['impossible', new Error('no'), /^Could not export/],
])('says why when the image is %s, and saves no file', async (_name, reason, text) => {
  vi.mocked(drawFlowImage).mockRejectedValue(reason)
  show()

  await save()

  expect(await screen.findByText(text)).toBeInTheDocument()
  expect(downloads).toEqual([])
})

it('says how many images are missing', async () => {
  vi.mocked(drawFlowImage).mockResolvedValue({ ...PNG, unreadableCount: 2 })
  show()

  await save()

  expect(await screen.findByText(/^Saved to downloads 2 images left out/)).toBeInTheDocument()
})

it('offers to copy only when the browser can copy an image', async () => {
  show()
  vi.stubGlobal('ClipboardItem', undefined)
  await openMenu()
  await screen.findByRole('menuitem', { name: 'Save PNG' })
  expect(screen.queryByRole('menuitem', { name: 'Copy PNG' })).not.toBeInTheDocument()
  cleanup()

  const write = vi.fn(() => Promise.resolve())
  vi.stubGlobal('ClipboardItem', class {})
  const user = userEvent.setup()
  vi.spyOn(navigator.clipboard, 'write').mockImplementation(write)
  show()
  await user.click(screen.getByRole('button', { name: 'Image of Buy: now?' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Copy PNG' }))

  expect(await screen.findByText('Copied')).toBeInTheDocument()
  expect(write).toHaveBeenCalledOnce()
  expect(downloads).toEqual([])
})
