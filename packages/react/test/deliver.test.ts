// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyPngOrSave, copyTextOrSave, isImageOpenToEveryone, savePng } from '../src/lib/deliver'

const PNG = () => Promise.resolve(new Blob(['png'], { type: 'image/png' }))
const downloads: string[] = []

function stubClipboard(clipboard: Partial<Clipboard> | undefined) {
  vi.stubGlobal('navigator', { clipboard })
}

describe('delivering a storyline', () => {
  beforeEach(() => {
    downloads.length = 0
    vi.stubGlobal('ClipboardItem', class {})
    URL.createObjectURL = () => 'blob:story'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('copies the image when the browser allows it', async () => {
    stubClipboard({ write: () => Promise.resolve() })

    expect(await copyPngOrSave(PNG(), 'story.png')).toBe('copied')
    expect(downloads).toEqual([])
  })

  it.each<[string, Partial<Clipboard> | undefined]>([
    ['refuses', { write: () => Promise.reject(new DOMException('no', 'NotAllowedError')) }],
    ['has no clipboard', undefined],
  ])('saves the image instead when the browser %s', async (_, clipboard) => {
    stubClipboard(clipboard)

    expect(await copyPngOrSave(PNG(), 'story.png')).toBe('saved')
    expect(downloads).toEqual(['story.png'])
  })

  it('saves the image when images cannot be put on the clipboard at all', async () => {
    vi.stubGlobal('ClipboardItem', undefined)
    stubClipboard({ write: () => Promise.resolve() })

    expect(await copyPngOrSave(PNG(), 'story.png')).toBe('saved')
  })

  it('saves the text when the clipboard refuses it', async () => {
    stubClipboard({ writeText: () => Promise.reject(new Error('no')) })

    expect(await copyTextOrSave('# hi', 'story.md')).toBe('saved')
    expect(downloads).toEqual(['story.md'])
  })

  it('reports a failure instead of throwing when there is no image', async () => {
    expect(await savePng(Promise.reject(new Error('blank')), 'story.png')).toBe('failed')
  })
})

describe('isImageOpenToEveryone', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each<[string, () => Promise<unknown>, boolean]>([
    ['an image', async () => new Response(null, { headers: { 'content-type': 'image/webp' } }), true],
    ['a sign-in page', async () => new Response(null, { headers: { 'content-type': 'text/html' } }), false],
    ['a refusal', async () => new Response(null, { status: 403 }), false],
    ['a server that does not answer HEAD', async () => new Response(null, { status: 405 }), true],
    ['another site that hides its answer', () => Promise.reject(new TypeError('Failed to fetch')), true],
  ])('%s → %s', async (_, answer, expected) => {
    vi.stubGlobal('fetch', answer)

    expect(await isImageOpenToEveryone('https://example.com/a.webp')).toBe(expected)
  })
})
