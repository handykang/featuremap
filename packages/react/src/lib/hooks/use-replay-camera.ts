import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import type { CanvasCamera } from '../../model/canvas-camera'
import type { Easing } from '../../model/replay-easing'
import { sceneAt, type ReplayFraming, type ReplayTrack } from '../../model/replay-scene'
import { momentAt } from '../../model/replay-timeline'
import type { CameraController } from './use-canvas-camera'
import type { ReplayPlayer } from './use-replay-player'

export interface ReplayCameraOptions {
  player: ReplayPlayer | null
  track: ReplayTrack | null
  framing: ReplayFraming | null
  camera: CameraController
  returnTo: RefObject<CanvasCamera | null>
  ease: Easing
  isInstant: boolean
}

export function useReplayCamera({ player, track, framing, camera, returnTo, ease, isInstant }: ReplayCameraOptions) {
  const isFollowing = useRef(true)

  useLayoutEffect(() => {
    if (!player) return
    isFollowing.current = true
    returnTo.current ??= camera.destination()
    return () => {
      const target = returnTo.current
      returnTo.current = null
      if (target) camera.moveTo(target)
    }
  }, [player, camera, returnTo])

  useLayoutEffect(() => {
    if (!player || !track || !framing) return
    let seenJumps = -1
    const follow = () => {
      const { time, jumps } = player.get()
      const hasJumped = jumps !== seenJumps
      if (hasJumped && seenJumps >= 0) isFollowing.current = true
      seenJumps = jumps
      if (!isFollowing.current) return
      const target = sceneAt(track, framing, momentAt(track.timeline, time), ease).camera
      const shouldGlide = !isInstant && (hasJumped || camera.isFlying())
      if (shouldGlide) camera.flyTo(target, framing.stage)
      else camera.moveTo(target)
    }
    follow()
    return player.subscribe(follow)
  }, [player, track, framing, camera, ease, isInstant])

  return useCallback(() => {
    isFollowing.current = false
  }, [])
}
