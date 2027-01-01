export interface Span {
  start: number
  end: number
  startGrowth: number
  endGrowth: number
}

export interface GrowingBox {
  across: Span
  down: Span
}

interface Cells {
  firstCol: number
  lastCol: number
  firstRow: number
  lastRow: number
}

const CELL = 256
const TOUCHING = 2

export function indexBoxes<T extends GrowingBox>(boxes: readonly T[], scale: number): (area: GrowingBox) => T[] {
  const cellsOf = ({ across, down }: GrowingBox): Cells => ({
    firstCol: Math.floor((across.start + across.startGrowth * scale - TOUCHING) / CELL),
    lastCol: Math.floor((across.end + across.endGrowth * scale + TOUCHING) / CELL),
    firstRow: Math.floor((down.start + down.startGrowth * scale - TOUCHING) / CELL),
    lastRow: Math.floor((down.end + down.endGrowth * scale + TOUCHING) / CELL),
  })
  const rows = new Map<number, Map<number, number[]>>()
  boxes.forEach((box, index) => {
    const { firstCol, lastCol, firstRow, lastRow } = cellsOf(box)
    for (let row = firstRow; row <= lastRow; row += 1) {
      const cols = rows.get(row) ?? new Map<number, number[]>()
      rows.set(row, cols)
      for (let col = firstCol; col <= lastCol; col += 1) {
        const cell = cols.get(col)
        if (cell) cell.push(index)
        else cols.set(col, [index])
      }
    }
  })

  return (area) => {
    const { firstCol, lastCol, firstRow, lastRow } = cellsOf(area)
    const found = new Set<number>()
    for (let row = firstRow; row <= lastRow; row += 1) {
      const cols = rows.get(row)
      if (!cols) continue
      for (let col = firstCol; col <= lastCol; col += 1) {
        for (const index of cols.get(col) ?? []) found.add(index)
      }
    }
    return [...found].map((index) => boxes[index]!)
  }
}
