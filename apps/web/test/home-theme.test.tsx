// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installBrowserShims } from '../../../packages/react/test/browser-shims'

const LIGHT_BAR = '#fafafa'
const DARK_BAR = '#0b0b0c'
const barColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content')

describe('browser bar color', () => {
  beforeEach(() => {
    installBrowserShims()
    vi.resetModules()
    window.localStorage.clear()
    document.head.innerHTML = `<meta name="theme-color" content="${LIGHT_BAR}">`
  })

  afterEach(cleanup)

  it('follows the theme chosen on the page', async () => {
    const { useHomeTheme } = await import('../src/home/use-home-theme')
    const { result } = renderHook(() => useHomeTheme())
    const colors = [barColor()]

    act(() => result.current.chooseTheme('dark'))
    colors.push(barColor())
    act(() => result.current.chooseTheme('light'))
    colors.push(barColor())

    expect(colors).toEqual([LIGHT_BAR, DARK_BAR, LIGHT_BAR])
  })

  it('starts dark when dark was saved', async () => {
    window.localStorage.setItem('featuremap:theme', 'dark')
    const { useHomeTheme } = await import('../src/home/use-home-theme')

    renderHook(() => useHomeTheme())

    expect(barColor()).toBe(DARK_BAR)
  })

  it.each(['index.html', 'ko/index.html'])('%s has a bar color to paint', async (page) => {
    const html = await readFile(path.resolve(import.meta.dirname, '..', page), 'utf8')

    expect(html).toContain(`<meta name="theme-color" content="${LIGHT_BAR}"`)
  })
})
