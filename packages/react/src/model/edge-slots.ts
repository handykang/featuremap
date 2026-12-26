import type { CardLookup, GridCard, SideRoute } from './edge-routes'

export interface EntrySlot {
  offset: number
  lane: number
  laneCount: number
}

export interface SlotPlan {
  exitOffset: (card: GridCard) => number
  entrySlot: (route: SideRoute) => EntrySlot
}

const SLOT_SPACING = 24
const BELOW_EVERY_ROW = 1e6

interface SlotClaim {
  origin: number
  isTrunk: boolean
  place: (slot: EntrySlot) => void
}

function entryOrigin(route: SideRoute): number {
  const { from, to } = route.request
  if (route.kind === 'cross-flow') return BELOW_EVERY_ROW
  if (route.kind === 'around') return route.rowChannel + 0.5
  return from.row === to.row ? to.row + 0.25 : from.row
}

function slotOffsets(count: number, trunkIndex: number, reach: number): number[] {
  const spread = trunkIndex < 0 ? (count - 1) / 2 : Math.max(trunkIndex, count - 1 - trunkIndex)
  const isTrunkCentered = trunkIndex >= 0 && spread * SLOT_SPACING <= reach
  const spacing = count > 1 ? Math.min(SLOT_SPACING, (reach * 2) / (count - 1)) : SLOT_SPACING
  const center = isTrunkCentered ? trunkIndex : (count - 1) / 2
  return Array.from({ length: count }, (_, index) => (index - center) * spacing)
}

export function planSlots(routes: readonly SideRoute[], lookup: CardLookup, reach: number): SlotPlan {
  const claimsByCorridor = new Map<string, SlotClaim[]>()
  const exitSlots = new Map<string, EntrySlot>()
  const entrySlots = new Map<SideRoute, EntrySlot>()
  const claim = (card: GridCard, leftCol: number, next: SlotClaim) => {
    const corridor = `${card.lane}|${card.row}|${leftCol}`
    claimsByCorridor.set(corridor, [...(claimsByCorridor.get(corridor) ?? []), next])
  }

  const sources = new Map(routes.map(({ request: { from } }) => [from.id, from]))
  for (const from of sources.values()) {
    claim(from, from.col, {
      origin: from.row,
      isTrunk: true,
      place: (slot) => exitSlots.set(from.id, slot),
    })
  }
  for (const route of routes) {
    if (route.kind === 'straight') continue
    const { to } = route.request
    claim(to, route.entrySide === 'right' ? to.col : lookup.previousCol(to), {
      origin: entryOrigin(route),
      isTrunk: false,
      place: (slot) => entrySlots.set(route, slot),
    })
  }

  for (const claims of claimsByCorridor.values()) {
    claims.sort((a, b) => a.origin - b.origin)
    const offsets = slotOffsets(claims.length, claims.findIndex(({ isTrunk }) => isTrunk), reach)
    const spacing = claims.length > 1 ? (offsets[1] ?? 0) - (offsets[0] ?? 0) : SLOT_SPACING
    const laneCount = Math.ceil(SLOT_SPACING / spacing)
    claims.forEach(({ place }, index) =>
      place({ offset: offsets[index] ?? 0, lane: index % laneCount, laneCount }),
    )
  }

  const exitSlot = ({ id }: GridCard) => exitSlots.get(id) ?? { offset: 0, lane: 0, laneCount: 1 }
  return {
    exitOffset: (card) => exitSlot(card).offset,
    entrySlot: (route) => entrySlots.get(route) ?? exitSlot(route.request.from),
  }
}
