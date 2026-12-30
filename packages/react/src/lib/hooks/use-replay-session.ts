import type { Replay } from '@featuremap/schema/browser'
import { useCallback, useMemo, useState } from 'react'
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

function withShownTitles(replay: Replay, shown: Replay | undefined): Replay {
  if (!shown || shown === replay) return replay
  return { ...replay, title: shown.title, steps: replay.steps.map((step, index) => ({ ...step, title: shown.steps[index]?.title ?? step.title })) }
}

export function useReplaySession(replays: readonly Replay[], openAtStart: Replay | null, isPlayingAtStart: boolean) {
  const [session, setSession] = useState<ReplaySession | null>(() =>
    openAtStart ? startSession(openAtStart, isPlayingAtStart) : null,
  )
  const open = useCallback((replay: Replay) => setSession(startSession(replay, true)), [])
  const close = useCallback(() => setSession(null), [])
  const shownReplay = session ? replays.find(({ id }) => id === session.replay.id) : undefined
  const shownSession = useMemo(() => session && { ...session, replay: withShownTitles(session.replay, shownReplay) }, [session, shownReplay])
  return { session: shownSession, open, close }
}
