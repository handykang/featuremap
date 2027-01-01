import type { ThemeSetting } from '@featuremap/react'

const THEME_KEY = 'featuremap:theme'

function readSavedTheme(): ThemeSetting | null {
  try {
    return window.localStorage.getItem(THEME_KEY) as ThemeSetting | null
  } catch {
    return null
  }
}

const isReaderPage = () => document.querySelector('meta[name="theme-color"]') !== null

export function paintSavedTheme(): void {
  if (isReaderPage()) return
  const saved = readSavedTheme()
  const isDark = saved === 'dark' || (saved === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  if (isDark) document.documentElement.classList.add('dark')
}
