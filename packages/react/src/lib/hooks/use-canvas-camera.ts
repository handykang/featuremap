import { useEffect, useState, useSyncExternalStore } from 'react'
import { hasArrived, motionToCamera, restingMotion, stepMotion, type CameraMotion } from '../../model/camera-flight'
import type { CanvasCamera } from '../../model/canvas-camera'
import type { Size } from '../../model/minimap'

const LONGEST_FRAME_SECONDS = 0.05

interface Flight {
  target: CanvasCamera
  stage: Size
  motion: CameraMotion
  frame: number
  lastTime: number | null
}

export interface CameraController {
  get: () => CanvasCamera
  destination: () => CanvasCamera
  isFlying: () => boolean
  subscribe: (listener: () => void) => () => void
  moveTo: (camera: CanvasCamera) => void
  flyTo: (camera: CanvasCamera, stage: Size) => void
  stop: () => void
}

export function createCameraController(initial: CanvasCamera): CameraController {
  let camera = initial
  let flight: Flight | null = null
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())

  const cancelFlight = () => {
    if (flight) cancelAnimationFrame(flight.frame)
    flight = null
  }

  const advance = (time: number) => {
    if (!flight) return
    const elapsed = flight.lastTime === null ? 1 / 60 : (time - flight.lastTime) / 1000
    const seconds = Math.min(Math.max(elapsed, 0), LONGEST_FRAME_SECONDS)
    flight.lastTime = time
    flight.motion = stepMotion(flight.motion, flight.target, flight.stage, seconds)
    if (hasArrived(flight.motion, flight.target, flight.stage)) {
      camera = flight.target
      flight = null
    } else {
      camera = motionToCamera(flight.motion, flight.stage)
      flight.frame = requestAnimationFrame(advance)
    }
    notify()
  }

  return {
    get: () => camera,
    destination: () => flight?.target ?? camera,
    isFlying: () => flight !== null,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    moveTo: (next) => {
      cancelFlight()
      camera = next
      notify()
    },
    flyTo: (target, stage) => {
      if (flight && flight.stage.width === stage.width && flight.stage.height === stage.height) {
        flight.target = target
        return
      }
      cancelFlight()
      flight = {
        target,
        stage,
        motion: restingMotion(camera, stage),
        frame: requestAnimationFrame(advance),
        lastTime: null,
      }
      notify()
    },
    stop: () => {
      if (!flight) return
      cancelFlight()
      notify()
    },
  }
}

export function useCanvasCamera(initial: CanvasCamera): CameraController {
  const [controller] = useState(() => createCameraController(initial))
  useEffect(() => () => controller.stop(), [controller])
  return controller
}

export function useCameraValue<T>(camera: CameraController, read: (current: CanvasCamera) => T): T {
  const readCurrent = () => read(camera.get())
  return useSyncExternalStore(camera.subscribe, readCurrent, readCurrent)
}
