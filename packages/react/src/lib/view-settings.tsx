import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  DEFAULT_VIEW_SETTINGS,
  formatViewSettings,
  parseViewSettings,
  READER_SETTINGS,
  readerViewSettings,
  withDefaults,
  type ViewSettings,
} from '../model/view-settings'
import { createBrowserStore, type SaveResult } from './browser-store'
import type { ThemeSetting } from './hooks/use-theme-setting'

const settingsStore = createBrowserStore<ViewSettings>({ key: 'featuremap:view-settings', parse: parseViewSettings, format: formatViewSettings })

export type SettingsAudience = 'team' | 'reader' | 'recording'

export interface ThemeChoice {
  setting: ThemeSetting
  pick: (setting: ThemeSetting) => SaveResult
  reset: () => SaveResult
}

export interface ViewSettingsControls {
  settings: ViewSettings
  readSaved: () => ViewSettings
  theme: ThemeChoice | null
  isUnsaved: boolean
  change: (changes: Partial<ViewSettings>) => void
  pickTheme: (setting: ThemeSetting) => void
  reset: () => void
}

const doNothing = () => undefined

const ViewSettingsContext = createContext<ViewSettingsControls>({
  settings: DEFAULT_VIEW_SETTINGS,
  readSaved: () => DEFAULT_VIEW_SETTINGS,
  theme: null,
  isUnsaved: false,
  change: doNothing,
  pickTheme: doNothing,
  reset: doNothing,
})

const REDUCED_MOTION_ATTRIBUTE = 'data-featuremap-reduced-motion'
let viewersReducingMotion = 0

function reduceMotionOnPage(): () => void {
  viewersReducingMotion += 1
  document.documentElement.setAttribute(REDUCED_MOTION_ATTRIBUTE, '')
  return () => {
    viewersReducingMotion -= 1
    if (viewersReducingMotion === 0) document.documentElement.removeAttribute(REDUCED_MOTION_ATTRIBUTE)
  }
}

function settingsFor(audience: SettingsAudience, saved: ViewSettings): ViewSettings {
  switch (audience) {
    case 'team':
      return saved
    case 'reader':
      return readerViewSettings(saved)
    case 'recording':
      return DEFAULT_VIEW_SETTINGS
  }
}

export function ViewSettingsProvider({ audience, theme, children }: { audience: SettingsAudience; theme: ThemeChoice | null; children: ReactNode }) {
  const saved = useSyncExternalStore(settingsStore.subscribe, settingsStore.get, () => DEFAULT_VIEW_SETTINGS)
  const settings = useMemo(() => settingsFor(audience, saved), [audience, saved])
  const readSaved = useCallback(() => settingsFor(audience, settingsStore.get()), [audience])
  const [isUnsaved, setUnsaved] = useState(false)

  const save = useCallback((next: ViewSettings, ...others: SaveResult[]) => {
    setUnsaved([settingsStore.save(next), ...others].includes('unsaved'))
  }, [])
  const change = useCallback((changes: Partial<ViewSettings>) => save({ ...settingsStore.get(), ...changes }), [save])
  const pickTheme = useCallback((setting: ThemeSetting) => setUnsaved(theme?.pick(setting) === 'unsaved'), [theme])
  const reset = useCallback(() => {
    const names = audience === 'reader' ? READER_SETTINGS : (Object.keys(DEFAULT_VIEW_SETTINGS) as Array<keyof ViewSettings>)
    save(withDefaults(settingsStore.get(), names), ...(theme ? [theme.reset()] : []))
  }, [audience, theme, save])

  const { isMotionReduced } = settings
  useEffect(() => (isMotionReduced ? reduceMotionOnPage() : undefined), [isMotionReduced])

  const controls = useMemo(
    () => ({ settings, readSaved, theme, isUnsaved, change, pickTheme, reset }),
    [settings, readSaved, theme, isUnsaved, change, pickTheme, reset],
  )
  return <ViewSettingsContext.Provider value={controls}>{children}</ViewSettingsContext.Provider>
}

export function useViewSettingsControls(): ViewSettingsControls {
  return useContext(ViewSettingsContext)
}

export function useViewSettings(): ViewSettings {
  return useViewSettingsControls().settings
}
