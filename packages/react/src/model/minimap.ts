export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

export interface MinimapTransform {
  scale: number
  offsetX: number
  offsetY: number
  bounds: Rect
}

export interface CanvasViewState {
  container: Size
  panX: number
  panY: number
  zoom: number
}

export function computeContentBounds(rects: ReadonlyArray<Rect>, fallback: Size): Rect {
  if (rects.length === 0) return { x: 0, y: 0, width: fallback.width, height: fallback.height }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const rect of rects) {
    minX = Math.min(minX, rect.x)
    minY = Math.min(minY, rect.y)
    maxX = Math.max(maxX, rect.x + rect.width)
    maxY = Math.max(maxY, rect.y + rect.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export function coversAnyCard(panel: Rect, cards: readonly Rect[], { panX, panY, zoom }: CanvasViewState): boolean {
  return cards.some((card) => {
    const left = panX + card.x * zoom
    const top = panY + card.y * zoom
    return (
      left < panel.x + panel.width &&
      left + card.width * zoom > panel.x &&
      top < panel.y + panel.height &&
      top + card.height * zoom > panel.y
    )
  })
}

export function unionRects(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  }
}

export function clampToSize(point: { x: number; y: number }, size: Size): { x: number; y: number } {
  return {
    x: Math.min(size.width, Math.max(0, point.x)),
    y: Math.min(size.height, Math.max(0, point.y)),
  }
}

export function computeMinimapTransform(bounds: Rect, mini: Size, padding = 4): MinimapTransform {
  const availW = Math.max(mini.width - padding * 2, 1)
  const availH = Math.max(mini.height - padding * 2, 1)
  const scale = Math.min(availW / Math.max(bounds.width, 1), availH / Math.max(bounds.height, 1))
  return {
    scale,
    offsetX: (mini.width - bounds.width * scale) / 2,
    offsetY: (mini.height - bounds.height * scale) / 2,
    bounds,
  }
}

export function worldToMinimap(
  transform: MinimapTransform,
  point: { x: number; y: number },
): { x: number; y: number } {
  return {
    x: transform.offsetX + (point.x - transform.bounds.x) * transform.scale,
    y: transform.offsetY + (point.y - transform.bounds.y) * transform.scale,
  }
}

export function minimapToWorld(
  transform: MinimapTransform,
  point: { x: number; y: number },
): { x: number; y: number } {
  return {
    x: (point.x - transform.offsetX) / transform.scale + transform.bounds.x,
    y: (point.y - transform.offsetY) / transform.scale + transform.bounds.y,
  }
}

export function computeVisibleWorldRect({ container, panX, panY, zoom }: CanvasViewState): Rect {
  return {
    x: -panX / zoom,
    y: -panY / zoom,
    width: container.width / zoom,
    height: container.height / zoom,
  }
}

export function computeViewportRect(transform: MinimapTransform, view: CanvasViewState, mini: Size): Rect {
  const world = computeVisibleWorldRect(view)
  const topLeft = worldToMinimap(transform, world)
  const width = world.width * transform.scale
  const height = world.height * transform.scale
  const left = Math.max(0, topLeft.x)
  const top = Math.max(0, topLeft.y)
  const right = Math.min(mini.width, topLeft.x + width)
  const bottom = Math.min(mini.height, topLeft.y + height)
  return {
    x: left,
    y: top,
    width: Math.max(right - left, 0),
    height: Math.max(bottom - top, 0),
  }
}

export function panForMinimapPoint(
  transform: MinimapTransform,
  point: { x: number; y: number },
  container: Size,
  zoom: number,
): { x: number; y: number } {
  const world = minimapToWorld(transform, point)
  return {
    x: container.width / 2 - world.x * zoom,
    y: container.height / 2 - world.y * zoom,
  }
}
