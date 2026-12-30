import { useMemo, useState, useSyncExternalStore } from 'react'
import { createBrowserStore, type SaveResult } from '../browser-store'
import type { ThemeMode } from '../theme'
import type { ThemeChoice } from '../view-settings'
import { useThemeSetting, type ThemeSetting } from './use-theme-setting'

const THEME_SETTINGS: readonly ThemeSetting[] = ['light', 'dark', 'system']

const themeStore = createBrowserStore<ThemeSetting | null>({
  key: 'featuremap:theme',
  parse: (text) => THEME_SETTINGS.find((setting) => setting === text) ?? null,
  format: (setting) => setting,
})

export interface ChosenThemeOptions {
  fixed: ThemeSetting | undefined
  opensWith: ThemeMode | undefined
}

export interface ChosenTheme {
  mode: ThemeMode
  choice: ThemeChoice | null
}

export function useChosenTheme({ fixed, opensWith }: ChosenThemeOptions): ChosenTheme {
  const saved = useSyncExternalStore(themeStore.subscribe, themeStore.get, () => null)
  const [pickedHere, setPickedHere] = useState<ThemeSetting | null>(null)
  const setting = fixed ?? (opensWith ? (pickedHere ?? opensWith) : (saved ?? 'light'))
  const mode = useThemeSetting(setting) ?? 'light'
  const isFixed = fixed !== undefined
  const choice = useMemo<ThemeChoice | null>(() => {
    if (isFixed) return null
    const choose = (next: ThemeSetting | null): SaveResult => {
      setPickedHere(next)
      return themeStore.save(next)
    }
    return { setting, pick: choose, reset: () => choose(null) }
  }, [isFixed, setting])
  return { mode, choice }
}
