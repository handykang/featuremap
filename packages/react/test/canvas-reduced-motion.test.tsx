// @vitest-environment jsdom
import path from 'node:path'
import { loadFeatureMap } from '@featuremap/schema'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { FeatureMapViewer } from '../src/components/FeatureMapViewer'
import { installBrowserShims } from './browser-shims'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('jumps to a card instead of flying when reduced motion is on', async () => {
  installBrowserShims({ isMotionReduced: true })
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(800)
  const doc = await loadFeatureMap(path.resolve(process.cwd(), 'examples/multi-file'))
  render(<FeatureMapViewer document={doc} />)

  fireEvent.keyDown(document.body, { key: 'ArrowRight' })

  expect(document.querySelector<HTMLElement>('.origin-top-left')?.style.transform).toMatch(/scale\(2\)$/)
})
