import type { Flow } from '@featuremap/schema/browser'
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import type { CellById } from '../../model/board-plan'
import { arrangeFlow, withMovedCards, type FlowPlaces, type MapMoves, type MovePlan } from '../../model/card-places'
import { cardKey } from '../../model/versions'
import type { SaveResult } from '../browser-store'
import { claimFirstNotice, openPlacesStore, type PlacesStore } from '../places-store'

export type PlacesNotice = { kind: SaveResult } | { kind: 'reset'; before: MapMoves }

interface CardPlacesOptions {
  mapName: string | null
  flows: readonly Flow[]
  sources: readonly Flow[]
  removedKeys: ReadonlySet<string>
}

export interface CardPlaces {
  byFlow: ReadonlyMap<string, FlowPlaces>
  arranged: ReadonlyMap<string, CellById>
  movedKeys: ReadonlySet<string>
  titles: ReadonlyMap<string, string>
  notice: PlacesNotice | null
  move: (flowId: string, plan: MovePlan) => void
  reset: (flowId: string | null) => void
  undoReset: () => void
  dismissNotice: () => void
}

const NO_MOVES: MapMoves = new Map()
const NO_ARRANGED: ReadonlyMap<string, CellById> = new Map()
const NO_KEYS: ReadonlySet<string> = new Set()
const noMoves = () => NO_MOVES
const neverChanges = () => () => undefined

export function useCardPlaces({ mapName, flows, sources, removedKeys }: CardPlacesOptions): CardPlaces {
  const store = useMemo(() => (mapName === null || typeof window === 'undefined' ? null : openPlacesStore(mapName)), [mapName])
  const moves = useSyncExternalStore(store?.subscribe ?? neverChanges, store?.get ?? noMoves, noMoves)
  const [given, setGiven] = useState<{ store: PlacesStore; notice: PlacesNotice } | null>(null)
  const notice = given !== null && given.store === store ? given.notice : null

  const byFlow = useMemo(() => {
    const sourceIds = new Set(sources.map(({ id }) => id))
    return new Map(
      flows.map((flow) => {
        const items = [...flow.cards, ...(flow.uses ?? [])]
        const removedIds = new Set(items.flatMap(({ id }) => (removedKeys.has(cardKey(flow.id, id)) ? [id] : [])))
        return [flow.id, arrangeFlow(flow, moves.get(flow.id) ?? new Map(), (flowId) => sourceIds.has(flowId), removedIds)] as const
      }),
    )
  }, [flows, sources, removedKeys, moves])
  const titles = useMemo(() => {
    const sourceTitles = new Map(sources.map(({ id, title }) => [id, title]))
    return new Map(
      flows.flatMap(({ id: flowId, cards, uses = [] }) => [
        ...cards.map(({ id, title }) => [cardKey(flowId, id), title] as const),
        ...uses.map(({ id, flow }) => [cardKey(flowId, id), sourceTitles.get(flow) ?? flow] as const),
      ]),
    )
  }, [flows, sources])
  const changed = useMemo(() => [...byFlow.values()].filter(({ movedIds }) => movedIds.size > 0), [byFlow])
  const arranged = useMemo(
    () => (changed.length > 0 ? new Map(changed.map(({ flowId, current }) => [flowId, current] as const)) : NO_ARRANGED),
    [changed],
  )
  const movedKeys = useMemo(
    () => (changed.length > 0 ? new Set(changed.flatMap(({ flowId, movedIds }) => [...movedIds].map((id) => cardKey(flowId, id)))) : NO_KEYS),
    [changed],
  )

  const move = useCallback(
    (flowId: string, plan: MovePlan) => {
      const places = byFlow.get(flowId)
      if (!store || !places) return
      const result = store.save(withMovedCards(store.get(), places, plan))
      setGiven(claimFirstNotice(result) ? { store, notice: { kind: result } } : null)
    },
    [store, byFlow],
  )
  const reset = useCallback(
    (flowId: string | null) => {
      if (!store) return
      const before = store.get()
      store.save(flowId === null ? NO_MOVES : new Map([...before].filter(([id]) => id !== flowId)))
      setGiven({ store, notice: { kind: 'reset', before } })
    },
    [store],
  )
  const undoReset = useCallback(() => {
    if (notice?.kind === 'reset') store?.save(notice.before)
    setGiven(null)
  }, [store, notice])
  const dismissNotice = useCallback(() => setGiven(null), [])

  return { byFlow, arranged, movedKeys, titles, notice, move, reset, undoReset, dismissNotice }
}
