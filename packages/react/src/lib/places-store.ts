import { formatMoves, parseMoves, type MapMoves } from '../model/card-places'
import { createBrowserStore, readText, writeText, type BrowserStore, type SaveResult } from './browser-store'

export type PlacesStore = BrowserStore<MapMoves>

const PLACES_PREFIX = 'featuremap:places:'
const NOTICE_KEY = 'featuremap:places-noticed'

const stores = new Map<string, PlacesStore>()

export function openPlacesStore(mapName: string): PlacesStore {
  const page = window.location.pathname.replace(/index\.html$/, '')
  const key = `${PLACES_PREFIX}${page}:${mapName}`
  const store =
    stores.get(key) ?? createBrowserStore({ key, parse: parseMoves, format: (moves: MapMoves) => (moves.size > 0 ? formatMoves(moves) : null) })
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
