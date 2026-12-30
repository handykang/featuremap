import { formatMoves, parseMoves, type MapMoves } from '../model/card-places'

export type SaveResult = 'saved' | 'unsaved'

export interface PlacesStore {
  get: () => MapMoves
  subscribe: (listener: () => void) => () => void
  save: (moves: MapMoves) => SaveResult
}

const PLACES_PREFIX = 'featuremap:places:'
const NOTICE_KEY = 'featuremap:places-noticed'
const NO_MOVES: MapMoves = new Map()

function readText(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeText(key: string, text: string | null): SaveResult {
  try {
    if (text === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, text)
    return 'saved'
  } catch {
    return 'unsaved'
  }
}

function createPlacesStore(key: string): PlacesStore {
  const listeners = new Set<() => void>()
  let shown = { text: null as string | null, moves: NO_MOVES }
  let unsaved: MapMoves | null = null
  const notify = () => listeners.forEach((listener) => listener())
  const hearOtherTabs = (event: StorageEvent) => {
    if (event.key === key || event.key === null) notify()
  }
  return {
    get: () => {
      if (unsaved) return unsaved
      const text = readText(key)
      if (text !== shown.text) shown = { text, moves: parseMoves(text) }
      return shown.moves
    },
    subscribe: (listener) => {
      if (listeners.size === 0) window.addEventListener('storage', hearOtherTabs)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) window.removeEventListener('storage', hearOtherTabs)
      }
    },
    save: (moves) => {
      const result = writeText(key, moves.size > 0 ? formatMoves(moves) : null)
      unsaved = result === 'saved' ? null : moves
      notify()
      return result
    },
  }
}

const stores = new Map<string, PlacesStore>()

export function openPlacesStore(mapName: string): PlacesStore {
  const page = window.location.pathname.replace(/index\.html$/, '')
  const key = `${PLACES_PREFIX}${page}:${mapName}`
  const store = stores.get(key) ?? createPlacesStore(key)
  stores.set(key, store)
  return store
}

const noticed = new Set<SaveResult>()

export function claimFirstNotice(result: SaveResult): boolean {
  if (noticed.has(result) || (result === 'saved' && readText(NOTICE_KEY) !== null)) return false
  noticed.add(result)
  if (result === 'saved') writeText(NOTICE_KEY, '1')
  return true
}
