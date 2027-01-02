// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { paintSavedTheme } from '../src/page-theme'

const isDark = () => document.documentElement.classList.contains('dark')
const deviceIsDark = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }))

afterEach(() => {
  document.documentElement.className = ''
  document.head.innerHTML = ''
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  ['dark', false, true],
  ['system', true, true],
  ['system', false, false],
  ['light', true, false],
])('paints the saved %s theme before the map arrives (dark device: %s)', (saved, device, expected) => {
  deviceIsDark(device)
  localStorage.setItem('featuremap:theme', saved)

  paintSavedTheme()

  expect(isDark()).toBe(expected)
})

it('leaves a reader page in the theme its owner chose', () => {
  document.head.innerHTML = '<meta name="theme-color" content="#fff">'
  localStorage.setItem('featuremap:theme', 'dark')

  paintSavedTheme()

  expect(isDark()).toBe(false)
})

it('stays light when the browser blocks saved settings', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError')
  })

  paintSavedTheme()

  expect(isDark()).toBe(false)
})
