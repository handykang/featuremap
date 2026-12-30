export type SaveResult = 'saved' | 'unsaved'

export interface BrowserStore<T> {
  get: () => T
  subscribe: (listener: () => void) => () => void
  save: (value: T) => SaveResult
}

export interface BrowserStoreOptions<T> {
  key: string
  parse: (text: string | null) => T
  format: (value: T) => string | null
}

export function readText(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeText(key: string, text: string | null): SaveResult {
  try {
    if (text === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, text)
    return 'saved'
  } catch {
    return 'unsaved'
  }
}

export function createBrowserStore<T>({ key, parse, format }: BrowserStoreOptions<T>): BrowserStore<T> {
  const listeners = new Set<() => void>()
  let shown: { text: string | null; value: T } = { text: null, value: parse(null) }
  let unsaved: { value: T } | null = null
  const notify = () => listeners.forEach((listener) => listener())
  const hearOtherTabs = (event: StorageEvent) => {
    if (event.key === key || event.key === null) notify()
  }
  return {
    get: () => {
      if (unsaved) return unsaved.value
      const text = readText(key)
      if (text !== shown.text) shown = { text, value: parse(text) }
      return shown.value
    },
    subscribe: (listener) => {
      if (listeners.size === 0) window.addEventListener('storage', hearOtherTabs)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) window.removeEventListener('storage', hearOtherTabs)
      }
    },
    save: (value) => {
      const result = writeText(key, format(value))
      unsaved = result === 'saved' ? null : { value }
      notify()
      return result
    },
  }
}
