import type { CardLookup, GridCard, SideRoute } from './edge-routes'

export interface EntrySlot {
  offset: number
  lane: number
  laneCount: number
  widestLabel: number
}

export interface SlotPlan {
  exitOffset: (card: GridCard) => number
  entrySlot: (route: SideRoute) => EntrySlot
}

const SLOT_SPACING = 40
const LINE_BESIDE_LABEL = 6
const STACK_CLEARANCE = 2
const LABEL_OVERHANG = 22
const BELOW_EVERY_ROW = 1e6

interface SlotClaim {
  origin: number
  isTrunk: boolean
  breadth: number
  place: (slot: EntrySlot) => void
}

function entryOrigin(route: SideRoute): number {
  const { from, to } = route.request
  if (route.kind === 'cross-flow') return BELOW_EVERY_ROW
  if (route.kind === 'around') return route.rowChannel + 0.5
  return from.row === to.row ? to.row + 0.25 : from.row
}

function widestLabelFor(count: number, reach: number): number {
  const besideLabels = (count - 1) * LINE_BESIDE_LABEL
  return ((reach + LABEL_OVERHANG) * 2 - besideLabels) / (1 + (count - 1) / 2)
}

function slotOffsets(count: number, trunkIndex: number, reach: number, widest: number): number[] {
  const spread = trunkIndex < 0 ? (count - 1) / 2 : Math.max(trunkIndex, count - 1 - trunkIndex)
  const isTrunkCentered = trunkIndex >= 0 && spread * widest <= reach
  const spacing = count > 1 ? Math.min(widest, (reach * 2) / (count - 1)) : widest
  const center = isTrunkCentered ? trunkIndex : (count - 1) / 2
  return Array.from({ length: count }, (_, index) => (index - center) * spacing)
}

export function planSlots(lane: number, routes: readonly SideRoute[], lookup: CardLookup, reachOf: (row: number) => number): SlotPlan {
  const claimsByCorridor = new Map<string, { reach: number; claims: SlotClaim[] }>()
  const exitSlots = new Map<string, EntrySlot>()
  const entrySlots = new Map<SideRoute, EntrySlot>()
  const claim = (card: GridCard, leftCol: number, next: SlotClaim) => {
    const corridor = `${card.row}|${leftCol}`
    const known = claimsByCorridor.get(corridor)
    if (known) known.claims.push(next)
    else claimsByCorridor.set(corridor, { reach: reachOf(card.row), claims: [next] })
  }

  const straightBreadth = new Map<string, number>()
  for (const { kind, request } of routes) {
    if (kind === 'straight') straightBreadth.set(request.from.id, Math.max(straightBreadth.get(request.from.id) ?? 0, request.labelBreadth))
  }
  const sources = new Map(routes.flatMap(({ request: { from } }) => (from.lane === lane ? [[from.id, from] as const] : [])))
  for (const from of sources.values()) {
    claim(from, from.col, {
      origin: from.row,
      isTrunk: true,
      breadth: straightBreadth.get(from.id) ?? 0,
      place: (slot) => exitSlots.set(from.id, slot),
    })
  }
  for (const route of routes) {
    const { to } = route.request
    if (route.kind === 'straight' || to.lane !== lane) continue
    claim(to, route.entrySide === 'right' ? to.col : lookup.previousCol(to), {
      origin: entryOrigin(route),
      isTrunk: false,
      breadth: route.request.labelBreadth,
      place: (slot) => entrySlots.set(route, slot),
    })
  }

  for (const { claims, reach } of claimsByCorridor.values()) {
    claims.sort((a, b) => a.origin - b.origin)
    const breadth = Math.max(SLOT_SPACING, ...claims.map((claim) => claim.breadth))
    const labelReach = Math.min(reach, Math.max(reach / 2, reach + LABEL_OVERHANG - breadth / 2))
    const canStack = (claims.length - 1) * (breadth + STACK_CLEARANCE) <= labelReach * 2
    const widest = Math.max(SLOT_SPACING, canStack ? breadth + STACK_CLEARANCE : breadth / 2 + LINE_BESIDE_LABEL)
    const offsets = slotOffsets(claims.length, claims.findIndex(({ isTrunk }) => isTrunk), labelReach, widest)
    const spacing = claims.length > 1 ? (offsets[1] ?? 0) - (offsets[0] ?? 0) : widest
    const laneCount = claims.length > 1 ? Math.ceil(breadth / spacing) : 1
    const widestLabel = widestLabelFor(claims.length, reach)
    claims.forEach(({ place }, index) =>
      place({ offset: offsets[index] ?? 0, lane: index % laneCount, laneCount, widestLabel }),
    )
  }

  const exitSlot = ({ id }: GridCard) => exitSlots.get(id) ?? { offset: 0, lane: 0, laneCount: 1, widestLabel: Infinity }
  return {
    exitOffset: (card) => exitSlot(card).offset,
    entrySlot: (route) => entrySlots.get(route) ?? exitSlot(route.request.from),
  }
}
