// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCameraController } from '../src/lib/hooks/use-canvas-camera'
import { hasArrived, motionToCamera, restingMotion, stepMotion } from '../src/model/camera-flight'

const STAGE = { width: 1200, height: 800 }
const HOME = { x: 0, y: 0, zoom: 1 }
const FAR = { x: -2000, y: -900, zoom: 2 }

function motionAfter(frames: number, seconds: number) {
  let motion = restingMotion(HOME, STAGE)
  for (let i = 0; i < frames; i++) motion = stepMotion(motion, FAR, STAGE, seconds)
  return motion
}

describe('camera flight', () => {
  it('keeps the camera where it is when a resting motion is read back', () => {
    const camera = motionToCamera(restingMotion(FAR, STAGE), STAGE)

    expect(camera.x).toBeCloseTo(FAR.x)
    expect(camera.zoom).toBeCloseTo(FAR.zoom)
  })

  it('arrives within a second and lands at the same place at any frame rate', () => {
    expect(hasArrived(motionAfter(60, 1 / 60), FAR, STAGE)).toBe(true)
    expect(motionAfter(12, 1 / 60).centerX.value).toBeCloseTo(motionAfter(24, 1 / 120).centerX.value, 6)
  })

  it('keeps going while the zoom is still rushing past the target', () => {
    const passing = restingMotion(HOME, STAGE)

    expect(hasArrived({ ...passing, logZoom: { value: 0, velocity: 3 } }, HOME, STAGE)).toBe(false)
  })
})

describe('camera controller', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('lands exactly on the target', () => {
    const camera = createCameraController(HOME)

    camera.flyTo(FAR, STAGE)
    vi.advanceTimersByTime(1500)

    expect(camera.get()).toEqual(FAR)
    expect(camera.isFlying()).toBe(false)
  })

  it('bends towards a new target from where it is, without a jump', () => {
    const camera = createCameraController(HOME)
    camera.flyTo({ ...HOME, x: -2000 }, STAGE)
    vi.advanceTimersByTime(100)
    const before = camera.get()

    camera.flyTo(HOME, STAGE)
    expect(camera.get()).toEqual(before)
    vi.advanceTimersByTime(16)

    expect(camera.get().x).toBeLessThan(before.x)
    vi.advanceTimersByTime(1500)
    expect(camera.get()).toEqual(HOME)
  })

  it.each([
    ['stop', (camera: ReturnType<typeof createCameraController>) => camera.stop()],
    ['moveTo', (camera: ReturnType<typeof createCameraController>) => camera.moveTo(camera.get())],
  ])('gives the camera back to the user at once on %s', (_name, interrupt) => {
    const camera = createCameraController(HOME)
    camera.flyTo(FAR, STAGE)
    vi.advanceTimersByTime(100)
    const held = camera.get()

    interrupt(camera)
    vi.advanceTimersByTime(500)

    expect(camera.get()).toEqual(held)
  })
})
