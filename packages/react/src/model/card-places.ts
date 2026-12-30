import type { Flow } from '@featuremap/schema/browser'
import { assignCells, cellOf, GRID_START, type CellById, type GridPoint } from './board-plan'
import type { CellRange } from './lane-cells'

export interface FlowPlaces {
  flowId: string
  original: CellById
  current: CellById
  movedIds: ReadonlySet<string>
}

const NEXT_TO: readonly GridPoint[] = [
  { col: 0, row: 1 },
  { col: 1, row: 0 },
  { col: 0, row: -1 },
  { col: -1, row: 0 },
]

export const isSameCell = (a: GridPoint | undefined, b: GridPoint | undefined) => a?.col === b?.col && a?.row === b?.row

const addSteps = (a: GridPoint, b: GridPoint): GridPoint => ({ col: a.col + b.col, row: a.row + b.row })

function nearestFreeCell(wanted: GridPoint, taken: ReadonlySet<string>): GridPoint {
  const seen = new Set([cellOf(wanted)])
  const queue = [wanted]
  for (const cell of queue) {
    if (!taken.has(cellOf(cell))) return cell
    for (const step of NEXT_TO) {
      const next = addSteps(cell, step)
      if (seen.has(cellOf(next))) continue
      seen.add(cellOf(next))
      queue.push(next)
    }
  }
  return wanted
}

export function arrangeFlow(flow: Flow, moves: CellById, isUsePlaced: (flowId: string) => boolean, removedIds: ReadonlySet<string> = new Set()): FlowPlaces {
  const original = assignCells(flow, (use) => isUsePlaced(use.flow))
  const current = new Map<string, GridPoint>()
  const taken = new Set<string>()
  const settle = (id: string, cell: GridPoint) => {
    current.set(id, cell)
    taken.add(cellOf(cell))
  }
  const removed = [...original].filter(([id]) => removedIds.has(id))
  const present = [...original].filter(([id]) => !removedIds.has(id))
  for (const [id, cell] of present) if (!moves.has(id)) settle(id, cell)
  const displaced: Array<[string, GridPoint]> = []
  for (const [id] of present) {
    const wanted = moves.get(id)
    if (!wanted) continue
    if (taken.has(cellOf(wanted))) displaced.push([id, wanted])
    else settle(id, wanted)
  }
  for (const [id, wanted] of displaced) settle(id, nearestFreeCell(wanted, taken))
  for (const [id, cell] of removed) settle(id, nearestFreeCell(moves.get(id) ?? cell, taken))
  return {
    flowId: flow.id,
    original,
    current: new Map([...original.keys()].map((id) => [id, current.get(id) ?? GRID_START])),
    movedIds: new Set([...original].flatMap(([id, cell]) => (moves.has(id) && !isSameCell(current.get(id), cell) ? [id] : []))),
  }
}

function rangeOf(cells: Iterable<GridPoint>): CellRange {
  const points = [...cells]
  const [cols, rows] = [points.map(({ col }) => col), points.map(({ row }) => row)]
  return {
    first: { col: Math.min(...cols), row: Math.min(...rows) },
    last: { col: Math.max(...cols), row: Math.max(...rows) },
  }
}

export function reachableSteps(current: CellById, ids: readonly string[]): CellRange {
  const all = rangeOf(current.values())
  const own = rangeOf(ids.flatMap((id) => current.get(id) ?? []))
  return {
    first: { col: all.first.col - 1 - own.first.col, row: all.first.row - 1 - own.first.row },
    last: { col: all.last.col + 1 - own.last.col, row: all.last.row + 1 - own.last.row },
  }
}

export function limitStep({ col, row }: GridPoint, { first, last }: CellRange): GridPoint {
  return {
    col: Math.min(last.col, Math.max(first.col, col)),
    row: Math.min(last.row, Math.max(first.row, row)),
  }
}

export interface MovePlan {
  moved: CellById
  displaced: CellById
}

export function planMove(current: CellById, ids: readonly string[], step: GridPoint): MovePlan {
  const moved = new Map(ids.flatMap((id) => {
    const cell = current.get(id)
    return cell ? [[id, addSteps(cell, step)] as const] : []
  }))
  if (isSameCell(step, GRID_START)) return { moved, displaced: new Map() }
  const landing = new Set([...moved.values()].map(cellOf))
  const back = { col: -step.col, row: -step.row }
  const vacatedBehind = (cell: GridPoint): GridPoint => {
    let behind = addSteps(cell, back)
    while (landing.has(cellOf(behind))) behind = addSteps(behind, back)
    return behind
  }
  const displaced = new Map(
    [...current].flatMap(([id, cell]) => (!moved.has(id) && landing.has(cellOf(cell)) ? [[id, vacatedBehind(cell)] as const] : [])),
  )
  return { moved, displaced }
}

export type MapMoves = ReadonlyMap<string, CellById>

const FARTHEST_CELL = 500

const isCellNumber = (value: unknown): value is number => Number.isInteger(value) && Math.abs(value as number) <= FARTHEST_CELL

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function parseMoves(text: string | null): MapMoves {
  if (text === null) return new Map()
  try {
    const saved: unknown = JSON.parse(text)
    if (!isRecord(saved) || !isRecord(saved.flows)) return new Map()
    return new Map(
      Object.entries(saved.flows).flatMap(([flowId, cells]) => {
        if (!isRecord(cells)) return []
        const moves = Object.entries(cells).flatMap(([id, cell]) =>
          Array.isArray(cell) && isCellNumber(cell[0]) && isCellNumber(cell[1]) ? [[id, { col: cell[0], row: cell[1] }] as const] : [],
        )
        return moves.length > 0 ? [[flowId, new Map(moves)] as const] : []
      }),
    )
  } catch {
    return new Map()
  }
}

export function formatMoves(moves: MapMoves): string {
  const flows = Object.fromEntries(
    [...moves].map(([flowId, cells]) => [flowId, Object.fromEntries([...cells].map(([id, { col, row }]) => [id, [col, row]]))]),
  )
  return JSON.stringify({ flows })
}

export function withMovedCards(moves: MapMoves, { flowId, original, current }: FlowPlaces, { moved, displaced }: MovePlan): MapMoves {
  const cells = new Map(moves.get(flowId))
  for (const [id, home] of original) {
    const cell = moved.get(id) ?? displaced.get(id) ?? (cells.has(id) ? current.get(id) : home)
    if (cell === undefined || isSameCell(cell, home)) cells.delete(id)
    else cells.set(id, cell)
  }
  const next = new Map(moves)
  if (cells.size > 0) next.set(flowId, cells)
  else next.delete(flowId)
  return next
}
