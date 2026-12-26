// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { acceptsCanvasShortcut, resolveCanvasShortcut } from '../src/model/canvas-shortcuts'

const press = (init: KeyboardEventInit) => resolveCanvasShortcut(new KeyboardEvent('keydown', init))

describe('resolveCanvasShortcut', () => {
  it.each([
    [{ key: 'ArrowLeft' }, 'previous-card'],
    [{ key: 'ArrowRight' }, 'next-card'],
    [{ key: 'f', code: 'KeyF' }, 'toggle-focus'],
    [{ key: 'ㄹ', code: 'KeyF' }, 'toggle-focus'],
    [{ key: '0', code: 'Digit0' }, 'fit-all'],
    [{ key: '!', code: 'Digit1', shiftKey: true }, 'fit-all'],
    [{ key: '+', code: 'Equal', shiftKey: true }, 'zoom-in'],
    [{ key: '=', code: 'Equal' }, 'zoom-in'],
    [{ key: '-', code: 'Minus' }, 'zoom-out'],
    [{ key: 'Escape' }, 'escape'],
  ] as const)('reads %o as %s', (init, shortcut) => {
    expect(press(init)).toBe(shortcut)
  })

  it.each([
    [{ key: 'k', code: 'KeyK', metaKey: true }],
    [{ key: 'f', code: 'KeyF', metaKey: true }],
    [{ key: '0', code: 'Digit0', ctrlKey: true }],
    [{ key: 'ArrowLeft', altKey: true }],
    [{ key: 'ArrowRight', shiftKey: true }],
    [{ key: '1', code: 'Digit1' }],
    [{ key: 'f', code: 'KeyF', isComposing: true }],
  ])('leaves %o to the browser', (init) => {
    expect(press(init)).toBeNull()
  })
})

describe('acceptsCanvasShortcut', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it.each([
    ['a plain button in the viewer', '<div id="viewer"><button data-target></button></div>', true],
    ['an input', '<div id="viewer"><input data-target></div>', false],
    ['editable text', '<div id="viewer"><p contenteditable="true"><b data-target></b></p></div>', false],
    ['an open menu', '<div id="viewer"></div><div role="menu"><button data-target></button></div>', false],
    ['tabs', '<div id="viewer"><div role="tablist"><button data-target></button></div></div>', false],
    ['the page around an embedded viewer', '<div id="viewer"></div><button data-target></button>', false],
  ])('handles focus on %s', (_name, html, expected) => {
    document.body.innerHTML = html

    expect(acceptsCanvasShortcut(document.querySelector('[data-target]'), document.querySelector('#viewer')!)).toBe(expected)
  })

  it('accepts keys while nothing is focused', () => {
    expect(acceptsCanvasShortcut(document.body, document.createElement('div'))).toBe(true)
  })
})
