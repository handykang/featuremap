import { useSyncExternalStore } from 'react'
import type { ThemeMode } from '../theme'

export type ThemeSetting = ThemeMode | 'system'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia?.(DARK_QUERY)
  if (!query) return () => {}
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function useThemeSetting(setting: ThemeSetting | undefined): ThemeMode | undefined {
  const isDeviceDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(DARK_QUERY).matches ?? false,
    () => false,
  )
  if (setting !== 'system') return setting
  return isDeviceDark ? 'dark' : 'light'
}
