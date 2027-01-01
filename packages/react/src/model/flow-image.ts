import type { CanvasLayout } from './canvas-layout'
import { toFileName } from './file-name'
import type { Rect, Size } from './minimap'

export interface FlowPicture {
  layout: CanvasLayout
  area: Rect
}

const MARGIN = 32
const SHARPEST = 4
const SHARP_ENOUGH = 2
const SMALLEST_SCALE = 1
const SMALLER = 0.75
const LONGEST_SIDE = 32_000
const USUAL_PIXELS = 64_000_000
const MOST_PIXELS = 250_000_000

export function pictureOfFlow(layout: CanvasLayout, flowId: string): FlowPicture | null {
  const lane = layout.lanes.find((candidate) => candidate.flowId === flowId)
  if (!lane) return null
  const isInFlow = (item: { flowId: string }) => item.flowId === flowId
  return {
    layout: {
      ...layout,
      lanes: [lane],
      nodes: layout.nodes.filter(isInFlow),
      uses: layout.uses.filter(isInFlow),
      edges: layout.edges.filter(isInFlow),
      cells: layout.cells.filter(isInFlow),
    },
    area: { x: lane.x - MARGIN, y: lane.y - MARGIN, width: lane.width + MARGIN * 2, height: lane.height + MARGIN * 2 },
  }
}

export function sharpestUsefulScale(screens: ReadonlyArray<{ original: Size; drawn: Size }>): number {
  const wanted = screens.map(({ original, drawn }) => Math.max(original.width / drawn.width, original.height / drawn.height))
  return Math.min(SHARPEST, Math.max(SHARP_ENOUGH, ...wanted))
}

export function listScalesToTry({ width, height }: Size, wanted: number): number[] {
  const pixels = width * height
  const fitting = Math.min(wanted, LONGEST_SIDE / Math.max(width, height), Math.max(SMALLEST_SCALE, Math.sqrt(USUAL_PIXELS / pixels)))
  if (fitting < SMALLEST_SCALE || pixels > MOST_PIXELS) return []
  const scales: number[] = []
  for (let scale = fitting; scale > SMALLEST_SCALE; scale *= SMALLER) scales.push(scale)
  return [...scales, SMALLEST_SCALE]
}

export function flowImageFileName(mapName: string, flowTitle: string, flowId: string): string {
  return `${[toFileName(mapName), toFileName(flowTitle) || toFileName(flowId)].filter(Boolean).join('-')}.png`
}
