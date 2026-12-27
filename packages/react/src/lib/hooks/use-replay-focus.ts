import { useLayoutEffect, useSyncExternalStore, type RefObject } from 'react'
import type { Easing } from '../../model/replay-easing'
import { focusAt, type ReplayTrack } from '../../model/replay-scene'
import { momentAt } from '../../model/replay-timeline'
import { cardKey } from '../../model/versions'
import type { ReplayPlayer } from './use-replay-player'

const OTHERS_FOCUS = '--fm-replay-others'
const STOPS_FOCUS = '--fm-replay-stops'
const neverChanges = () => () => undefined

export function usePlayerCardKey(player: ReplayPlayer | null, track: ReplayTrack | null): string | null {
  const read = () => {
    if (!player || !track) return null
    const { step } = momentAt(track.timeline, player.get().time)
    const stop = track.stops[track.stopOfStep[step] ?? 0]
    return stop ? cardKey(stop.flowId, stop.card.id) : null
  }
  return useSyncExternalStore(player?.subscribe ?? neverChanges, read, read)
}

export function useReplayFocus(
  stageRef: RefObject<HTMLElement | null>,
  player: ReplayPlayer | null,
  track: ReplayTrack | null,
  ease: Easing,
): void {
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage || !player || !track) return
    const paint = () => {
      const { others, stops } = focusAt(momentAt(track.timeline, player.get().time), ease)
      stage.style.setProperty(OTHERS_FOCUS, others.toFixed(3))
      stage.style.setProperty(STOPS_FOCUS, stops.toFixed(3))
    }
    paint()
    const unsubscribe = player.subscribe(paint)
    return () => {
      unsubscribe()
      stage.style.removeProperty(OTHERS_FOCUS)
      stage.style.removeProperty(STOPS_FOCUS)
    }
  }, [stageRef, player, track, ease])
}
