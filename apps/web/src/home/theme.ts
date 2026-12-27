import { parseTheme, THEME_KEY, type Theme } from './entry'
import { readSaved } from './storage'

const BROWSER_BAR_COLOR: Record<Theme, string> = { light: '#fafafa', dark: '#0b0b0c' }

export const DARK_DEVICE = '(prefers-color-scheme: dark)'

export function currentTheme(): Theme {
  return parseTheme(readSaved(THEME_KEY)) ?? (window.matchMedia(DARK_DEVICE).matches ? 'dark' : 'light')
}

export function paintTheme(theme: Theme): void {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BROWSER_BAR_COLOR[theme])
}
