import { describe, expect, it } from 'vitest'
import {
  clampToSize,
  computeContentBounds,
  computeMinimapTransform,
  computeViewportRect,
  computeVisibleWorldRect,
  minimapToWorld,
  panForMinimapPoint,
  unionRects,
  worldToMinimap,
} from '../src/model/minimap'

const MINI = { width: 154, height: 72 }

describe('minimap geometry', () => {
  it('computes the bounding box of all nodes', () => {
    const bounds = computeContentBounds(
      [
        { x: 10, y: 20, width: 100, height: 50 },
        { x: 300, y: 200, width: 100, height: 50 },
      ],
      { width: 1, height: 1 },
    )
    expect(bounds).toEqual({ x: 10, y: 20, width: 390, height: 230 })
  })

  it('falls back to the given size when there are no nodes', () => {
    expect(computeContentBounds([], { width: 960, height: 540 })).toEqual({
      x: 0,
      y: 0,
      width: 960,
      height: 540,
    })
  })

  it('fits and centers content inside the minimap', () => {
    const t = computeMinimapTransform({ x: 0, y: 0, width: 1000, height: 100 }, MINI)
    expect(t.scale).toBeCloseTo(146 / 1000)
    expect(t.offsetX).toBeCloseTo(4)
    expect(t.offsetY).toBeCloseTo((72 - 100 * t.scale) / 2)
  })

  it('round-trips world and minimap coordinates', () => {
    const t = computeMinimapTransform({ x: 40, y: 30, width: 800, height: 400 }, MINI)
    const p = worldToMinimap(t, { x: 240, y: 130 })
    const back = minimapToWorld(t, p)
    expect(back.x).toBeCloseTo(240)
    expect(back.y).toBeCloseTo(130)
  })

  it('derives the visible world rect from pan and zoom', () => {
    const rect = computeVisibleWorldRect({
      container: { width: 800, height: 600 },
      panX: -200,
      panY: -100,
      zoom: 2,
    })
    expect(rect).toEqual({ x: 100, y: 50, width: 400, height: 300 })
  })

  it('shrinks the viewport rect when zooming in', () => {
    const t = computeMinimapTransform({ x: 0, y: 0, width: 2000, height: 1000 }, MINI)
    const base = { container: { width: 800, height: 600 }, panX: 0, panY: 0 }
    const out = computeViewportRect(t, { ...base, zoom: 0.5 }, MINI)
    const inn = computeViewportRect(t, { ...base, zoom: 1.5 }, MINI)
    expect(inn.width).toBeLessThan(out.width)
  })

  it('moves the viewport rect right when panning left', () => {
    const t = computeMinimapTransform({ x: 0, y: 0, width: 2000, height: 1000 }, MINI)
    const view = { container: { width: 800, height: 600 }, panX: 0, panY: 0, zoom: 1 }
    const a = computeViewportRect(t, view, MINI)
    const b = computeViewportRect(t, { ...view, panX: -400 }, MINI)
    expect(b.x).toBeGreaterThan(a.x)
  })

  it('clamps the viewport rect to the minimap box', () => {
    const t = computeMinimapTransform({ x: 0, y: 0, width: 400, height: 200 }, MINI)
    const rect = computeViewportRect(
      t,
      { container: { width: 4000, height: 3000 }, panX: 500, panY: 500, zoom: 1 },
      MINI,
    )
    expect(rect.x).toBeGreaterThanOrEqual(0)
    expect(rect.x + rect.width).toBeLessThanOrEqual(MINI.width)
    expect(rect.y + rect.height).toBeLessThanOrEqual(MINI.height)
  })

  it('centers the viewport on a clicked minimap point', () => {
    const t = computeMinimapTransform({ x: 0, y: 0, width: 2000, height: 1000 }, MINI)
    const container = { width: 800, height: 600 }
    const zoom = 1
    const point = { x: 77, y: 36 }
    const pan = panForMinimapPoint(t, point, container, zoom)
    const rect = computeViewportRect(t, { container, panX: pan.x, panY: pan.y, zoom }, {
      width: 10000,
      height: 10000,
    })
    expect(rect.x + rect.width / 2).toBeCloseTo(point.x)
    expect(rect.y + rect.height / 2).toBeCloseTo(point.y)
  })

  it('covers both rects when the viewport reaches past the content', () => {
    expect(
      unionRects({ x: 0, y: 0, width: 100, height: 50 }, { x: -20, y: 10, width: 60, height: 90 }),
    ).toEqual({ x: -20, y: 0, width: 120, height: 100 })
  })

  it('clamps points outside the minimap to its edges', () => {
    expect(clampToSize({ x: -5, y: 999 }, MINI)).toEqual({ x: 0, y: 72 })
  })
})
