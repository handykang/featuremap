import type { Replay } from '@featuremap/schema/browser'
import { useCallback, useState } from 'react'
import { buildReplayTimeline, type ReplayTimeline } from '../../model/replay-timeline'
import { createReplayPlayer, type ReplayPlayer } from './use-replay-player'

export interface ReplaySession {
  replay: Replay
  timeline: ReplayTimeline
  player: ReplayPlayer
}

export interface ReplayControls {
  duration: number
  showFrame: (seconds: number) => Promise<void>
}

function startSession(replay: Replay, isPlaying: boolean): ReplaySession {
  const timeline = buildReplayTimeline(replay.steps)
  return { replay, timeline, player: createReplayPlayer(timeline.duration, isPlaying) }
}

export function useReplaySession(openAtStart: Replay | null, isPlayingAtStart: boolean) {
  const [session, setSession] = useState<ReplaySession | null>(() =>
    openAtStart ? startSession(openAtStart, isPlayingAtStart) : null,
  )
  const open = useCallback((replay: Replay) => setSession(startSession(replay, true)), [])
  const close = useCallback(() => setSession(null), [])
  return { session, open, close }
}
