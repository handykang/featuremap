import type { Board, Grid } from './board-plan'
import { BOARD_PADDING } from './board-plan'
import { curveBetween, type EdgeGeometry } from './edge-curve'
import { traceEdges } from './edge-router'
import { at, sizeOnGrid } from './lane-plan'
import type { GridAxis } from './lane-cells'
import type { Rect } from './minimap'
import type { Point } from './rounded-path'

interface BoardDrawing {
  width: number
  height: number
  lanes: Rect[]
  items: Rect[]
  axes: Array<{ cols: GridAxis; rows: GridAxis }>
  geometries: EdgeGeometry[]
}

export function drawGrid({ flows, items: gridItems, edges, direction, hasRoutes }: Grid, board: Board): BoardDrawing {
  const { plan, places, bandTops, bandBottoms, height } = board
  const { metrics } = plan
  const lanes = flows.map((_, lane): Rect => {
    const { x, band } = places[lane] ?? { x: BOARD_PADDING, band: 0 }
    return { x, y: bandTops[band] ?? BOARD_PADDING, width: at(plan.lanes, lane).columns.width, height: metrics.padTop + at(plan.lanes, lane).rows.height }
  })
  const items = gridItems.map((item): Rect => {
    const { lane, col, row } = item
    const size = sizeOnGrid(item, metrics)
    const { columns, rows } = at(plan.lanes, lane)
    return {
      x: (lanes[lane]?.x ?? 0) + at(columns.starts, col),
      y: (lanes[lane]?.y ?? 0) + metrics.padTop + at(rows.starts, row) + (at(rows.heights, row) - size.height) / 2,
      width: size.width,
      height: size.height,
    }
  })
  const axes = plan.lanes.map(({ columns, rows }, lane) => {
    const { x, y } = lanes[lane] ?? { x: 0, y: 0 }
    return {
      cols: {
        spans: columns.starts.map((start, col) => ({ start: x + start, size: at(columns.widths, col) })),
        size: metrics.nodeWidth,
        gap: metrics.colGap,
      },
      rows: {
        spans: rows.starts.map((start, row) => ({ start: y + metrics.padTop + start, size: at(rows.heights, row) })),
        size: metrics.nodeHeight,
        gap: metrics.rowGap,
      },
    }
  })
  const rectOf = new Map(gridItems.map(({ id }, index) => [id, items[index]]))
  const geometries: EdgeGeometry[] = hasRoutes
    ? traceEdges(plan, {
        lanes: places.map((place, lane) => ({ ...place, y: (lanes[lane]?.y ?? 0) + metrics.padTop })),
        bandBottoms,
      })
    : edges.flatMap(({ from, to }) => {
        const [start, end] = [rectOf.get(from.id), rectOf.get(to.id)]
        return start && end ? [curveBetween(start, end)] : []
      })
  const drawing = { width: Math.max(...lanes.map((lane) => lane.x + lane.width)) + BOARD_PADDING, height, lanes, items, axes, geometries }
  return direction === 'downward' ? turnDrawing(drawing) : drawing
}

const swapPairs = (path: string) => path.replace(/(-?[\d.e-]+) (-?[\d.e-]+)/g, '$2 $1')

const turnPoint = ({ x, y }: Point): Point => ({ x: y, y: x })

const turnRect = ({ x, y, width, height }: Rect): Rect => ({ x: y, y: x, width: height, height: width })

function turnDrawing({ width, height, lanes, items, axes, geometries }: BoardDrawing): BoardDrawing {
  return {
    width: height,
    height: width,
    lanes: lanes.map(turnRect),
    items: items.map(turnRect),
    axes,
    geometries: geometries.map(({ path, labelX, labelY, corners }) => ({
      path: swapPairs(path),
      labelX: labelY,
      labelY: labelX,
      ...(corners ? { corners: corners.map(turnPoint) } : {}),
    })),
  }
}
