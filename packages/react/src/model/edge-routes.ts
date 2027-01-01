import type { Size } from './minimap'

export interface GridCard {
  id: string
  lane: number
  col: number
  row: number
  size?: Size
}

export interface EdgeRequest {
  from: GridCard
  to: GridCard
  labelWidth: number
  labelBreadth: number
  arrowLength: number
  isStoryStep?: boolean
}

export type EntrySide = 'left' | 'right'

export type EdgeRoute =
  | { kind: 'drop'; request: EdgeRequest }
  | { kind: 'straight'; request: EdgeRequest; entrySide: 'left' }
  | { kind: 'forward'; request: EdgeRequest; entrySide: 'left' }
  | { kind: 'hook'; request: EdgeRequest; entrySide: 'right' }
  | { kind: 'around'; request: EdgeRequest; entrySide: EntrySide; rowChannel: number }
  | { kind: 'cross-flow'; request: EdgeRequest; entrySide: 'left' }

export type SideRoute = Exclude<EdgeRoute, { kind: 'drop' }>

export interface CardLookup {
  hasCardBetween: (row: number, afterCol: number, beforeCol: number) => boolean
  previousCol: (card: GridCard) => number
}

export function createCardLookup(cardsInLane: readonly GridCard[]): CardLookup {
  const colsByRow = new Map<number, number[]>()
  for (const { row, col } of cardsInLane) {
    const cols = colsByRow.get(row)
    if (cols) cols.push(col)
    else colsByRow.set(row, [col])
  }
  const colsIn = (row: number) => colsByRow.get(row) ?? []
  return {
    hasCardBetween: (row, afterCol, beforeCol) => colsIn(row).some((col) => col > afterCol && col < beforeCol),
    previousCol: ({ row, col }) => colsIn(row).reduce((previous, other) => (other < col ? Math.max(previous, other) : previous), -1),
  }
}

function rowChannelLeaving(from: GridCard, to: GridCard): number {
  return to.row < from.row ? from.row - 1 : from.row
}

export function chooseRoutes(
  requests: readonly EdgeRequest[],
  lookup: CardLookup,
  maxDropLabelWidth: number,
): EdgeRoute[] {
  const directPairs = new Set<string>()
  const claimDirect = (from: GridCard, to: GridCard) => {
    const pair = `${from.id}\u0000${to.id}`
    if (directPairs.has(pair)) return false
    directPairs.add(pair)
    return true
  }

  return requests.map((request): EdgeRoute => {
    const { from, to, labelWidth, isStoryStep } = request
    if (from.lane !== to.lane) return { kind: 'cross-flow', request, entrySide: 'left' }
    if (from.col === to.col) {
      const isDirectlyBelow = to.row === from.row + 1 && labelWidth <= maxDropLabelWidth
      return isDirectlyBelow && claimDirect(from, to)
        ? { kind: 'drop', request }
        : { kind: 'hook', request, entrySide: 'right' }
    }
    const rowChannel = rowChannelLeaving(from, to)
    if (to.col < from.col) return { kind: 'around', request, entrySide: isStoryStep ? 'left' : 'right', rowChannel }
    if (lookup.hasCardBetween(to.row, from.col, to.col)) {
      return { kind: 'around', request, entrySide: 'left', rowChannel }
    }
    return from.row === to.row && claimDirect(from, to)
      ? { kind: 'straight', request, entrySide: 'left' }
      : { kind: 'forward', request, entrySide: 'left' }
  })
}

export function arrivalChannel({ request: { to }, entrySide }: SideRoute): number {
  return entrySide === 'left' ? to.col - 1 : to.col
}

export function isSideRoute(route: EdgeRoute): route is SideRoute {
  return route.kind !== 'drop'
}
