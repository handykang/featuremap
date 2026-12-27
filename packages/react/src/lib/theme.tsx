import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react'

export type ThemeMode = 'light' | 'dark'

export interface ThemeContextValue {
  theme: ThemeMode
  resolvedTheme: ThemeMode
  isFixed: boolean
  setTheme: (theme: ThemeMode) => void
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  resolvedTheme: 'light',
  isFixed: false,
  setTheme: () => {},
})

function readStoredTheme(storageKey: string | undefined): ThemeMode | null {
  if (!storageKey) return null
  try {
    const raw = window.localStorage.getItem(storageKey)
    return raw === 'light' || raw === 'dark' ? raw : null
  } catch {
    return null
  }
}

function writeStoredTheme(storageKey: string | undefined, theme: ThemeMode): void {
  if (!storageKey) return
  try {
    window.localStorage.setItem(storageKey, theme)
  } catch {
    return
  }
}

function applyRootDarkClass(theme: ThemeMode): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
}

export interface ThemeProviderProps {
  defaultTheme?: ThemeMode
  theme?: ThemeMode
  onThemeChange?: (theme: ThemeMode) => void
  storageKey?: string
  children: ReactNode
}

export function ThemeProvider({
  defaultTheme = 'light',
  theme: controlledTheme,
  onThemeChange,
  storageKey,
  children,
}: ThemeProviderProps) {
  const [internalTheme, setInternalTheme] = useState<ThemeMode>(() => {
    if (controlledTheme) return controlledTheme
    return readStoredTheme(storageKey) ?? defaultTheme
  })

  const activeTheme = controlledTheme ?? internalTheme

  useLayoutEffect(() => {
    applyRootDarkClass(activeTheme)
  }, [activeTheme])

  useEffect(() => {
    applyRootDarkClass(activeTheme)
  }, [activeTheme])

  const setTheme = useCallback(
    (next: ThemeMode) => {
      applyRootDarkClass(next)
      if (!controlledTheme) {
        setInternalTheme(next)
        writeStoredTheme(storageKey, next)
      }
      onThemeChange?.(next)
    },
    [controlledTheme, onThemeChange, storageKey],
  )

  const isFixed = controlledTheme !== undefined && onThemeChange === undefined
  const value = useMemo<ThemeContextValue>(
    () => ({ theme: activeTheme, resolvedTheme: activeTheme, isFixed, setTheme }),
    [activeTheme, isFixed, setTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext)
}
