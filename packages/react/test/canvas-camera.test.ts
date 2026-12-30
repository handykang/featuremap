import { describe, expect, it } from 'vitest'
import { findCenterSpot, keepSpotCentered, MAX_ZOOM, placeBeside, zoomAt } from '../src/model/canvas-camera'

describe('zoomAt', () => {
  it('does not move the camera once the zoom limit is reached', () => {
    const camera = { x: 10, y: 20, zoom: MAX_ZOOM }
    expect(zoomAt(camera, 0.12, { x: 400, y: 300 })).toEqual(camera)
  })
})

describe('placeBeside', () => {
  const stage = { width: 1000, height: 600 }
  const popover = { width: 300, height: 240 }

  it('prefers the right side of the card', () => {
    expect(placeBeside({ x: 100, y: 80, width: 240, height: 170 }, popover, stage)).toEqual({ left: 352, top: 80 })
  })

  it('flips to the left near the right edge and stays above the bottom edge', () => {
    expect(placeBeside({ x: 700, y: 500, width: 240, height: 170 }, popover, stage)).toEqual({ left: 388, top: 352 })
  })

  it('stays inside the stage when neither side fits', () => {
    expect(placeBeside({ x: 100, y: -50, width: 800, height: 170 }, popover, stage)).toEqual({ left: 692, top: 8 })
  })
})

describe('keeping the middle of the screen while cards change size', () => {
  const stage = { width: 1000, height: 600 }
  const small = [
    { key: 'a', x: 0, y: 0, width: 320, height: 252 },
    { key: 'b', x: 500, y: 0, width: 320, height: 252 },
  ]
  const large = [
    { key: 'a', x: 0, y: 0, width: 640, height: 450 },
    { key: 'b', x: 820, y: 0, width: 640, height: 450 },
  ]
  const middleOf = (camera: { x: number; y: number; zoom: number }) => ({ x: (500 - camera.x) / camera.zoom, y: (300 - camera.y) / camera.zoom })

  it('keeps the zoom and the same point of the card in the middle', () => {
    const camera = { zoom: 0.8, x: 500 - 580 * 0.8, y: 300 - 63 * 0.8 }
    const spot = findCenterSpot(camera, stage, small)!
    const after = keepSpotCentered(camera.zoom, spot, large[1]!, stage)

    expect(spot.key).toBe('b')
    expect(after.zoom).toBe(0.8)
    expect(middleOf(after).x).toBeCloseTo(820 + 640 / 4)
    expect(middleOf(after).y).toBeCloseTo(450 / 4)
  })

  it('keeps the distance to the nearest card when the middle is empty', () => {
    const camera = { zoom: 1, x: 500 - 480, y: 300 - 100 }
    const spot = findCenterSpot(camera, stage, small)!

    expect(spot.key).toBe('b')
    expect(middleOf(keepSpotCentered(1, spot, large[1]!, stage)).x).toBeCloseTo(800)
  })

  it('has nothing to hold on an empty canvas', () => {
    expect(findCenterSpot({ zoom: 1, x: 0, y: 0 }, stage, [])).toBeNull()
  })
})
