import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { THEME_KEY, type Theme } from './entry'
import { save } from './storage'
import { currentTheme, DARK_DEVICE, paintTheme } from './theme'

let chosenThisVisit: Theme | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  const device = window.matchMedia(DARK_DEVICE)
  listeners.add(listener)
  device.addEventListener('change', listener)
  return () => {
    listeners.delete(listener)
    device.removeEventListener('change', listener)
  }
}

export function useHomeTheme() {
  const theme = useSyncExternalStore<Theme>(subscribe, () => chosenThisVisit ?? currentTheme(), () => 'light')
  useEffect(() => paintTheme(theme), [theme])
  const chooseTheme = useCallback((next: Theme) => {
    chosenThisVisit = next
    save(THEME_KEY, next)
    for (const listener of listeners) listener()
  }, [])
  return { theme, chooseTheme }
}
