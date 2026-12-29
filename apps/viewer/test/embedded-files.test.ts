// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeEmbeddedResolver } from '../src/bundle'

beforeEach(() => {
  let count = 0
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => `blob:null/${++count}`) }))
  document.body.innerHTML = `<script type="text/plain" id="file-1" data-type="image/svg+xml">${btoa('<svg/>')}</script>`
})
afterEach(() => vi.unstubAllGlobals())

it('reads a file once, also when two names share it', async () => {
  const resolve = makeEmbeddedResolver({ 'a.svg': 'file-1', 'b.svg': 'file-1' })

  expect([resolve('a.svg'), resolve('b.svg'), resolve('a.svg')]).toEqual(['blob:null/1', 'blob:null/1', 'blob:null/1'])
  const [blob] = vi.mocked(URL.createObjectURL).mock.calls[0] as [Blob]
  expect({ type: blob.type, size: blob.size }).toEqual({ type: 'image/svg+xml', size: 6 })
})

it.each([
  ['https://example.com/a.png', 'https://example.com/a.png'],
  ['//example.com/a.png', 'https://example.com/a.png'],
  ['missing.png', 'data:,'],
  ['constructor', 'data:,'],
])('turns %s into %s, never into a file next to the page', (reference, url) => {
  expect(makeEmbeddedResolver({})(reference)).toBe(url)
})
