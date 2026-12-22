import { describe, expect, it } from 'vitest'
import { MAX_ZOOM, placeBeside, zoomAt } from '../src/model/canvas-camera'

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
