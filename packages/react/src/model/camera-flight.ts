import type { CanvasCamera } from './canvas-camera'
import type { Size } from './minimap'

const STIFFNESS_PER_SECOND = 13
const SETTLED_PIXELS = 0.25
const SETTLED_LOG_ZOOM = 0.001
const SETTLED_SPEED = 4
const SETTLED_ZOOM_SPEED = 0.02

interface Axis {
  value: number
  velocity: number
}

export interface CameraMotion {
  centerX: Axis
  centerY: Axis
  logZoom: Axis
}

function stepAxis(axis: Axis, target: number, seconds: number): Axis {
  const distance = axis.value - target
  const impulse = axis.velocity + STIFFNESS_PER_SECOND * distance
  const decay = Math.exp(-STIFFNESS_PER_SECOND * seconds)
  return {
    value: target + (distance + impulse * seconds) * decay,
    velocity: (axis.velocity - STIFFNESS_PER_SECOND * impulse * seconds) * decay,
  }
}

export function restingMotion(camera: CanvasCamera, stage: Size): CameraMotion {
  return {
    centerX: { value: (stage.width / 2 - camera.x) / camera.zoom, velocity: 0 },
    centerY: { value: (stage.height / 2 - camera.y) / camera.zoom, velocity: 0 },
    logZoom: { value: Math.log(camera.zoom), velocity: 0 },
  }
}

export function motionToCamera(motion: CameraMotion, stage: Size): CanvasCamera {
  const zoom = Math.exp(motion.logZoom.value)
  return {
    zoom,
    x: stage.width / 2 - motion.centerX.value * zoom,
    y: stage.height / 2 - motion.centerY.value * zoom,
  }
}

export function stepMotion(
  motion: CameraMotion,
  target: CanvasCamera,
  stage: Size,
  seconds: number,
): CameraMotion {
  const goal = restingMotion(target, stage)
  return {
    centerX: stepAxis(motion.centerX, goal.centerX.value, seconds),
    centerY: stepAxis(motion.centerY, goal.centerY.value, seconds),
    logZoom: stepAxis(motion.logZoom, goal.logZoom.value, seconds),
  }
}

export function hasArrived(motion: CameraMotion, target: CanvasCamera, stage: Size): boolean {
  const goal = restingMotion(target, stage)
  const isCenterSettled = (['centerX', 'centerY'] as const).every(
    (axis) =>
      Math.abs(motion[axis].value - goal[axis].value) * target.zoom < SETTLED_PIXELS &&
      Math.abs(motion[axis].velocity) * target.zoom < SETTLED_SPEED,
  )
  const isZoomSettled =
    Math.abs(motion.logZoom.value - goal.logZoom.value) < SETTLED_LOG_ZOOM &&
    Math.abs(motion.logZoom.velocity) < SETTLED_ZOOM_SPEED
  return isCenterSettled && isZoomSettled
}
