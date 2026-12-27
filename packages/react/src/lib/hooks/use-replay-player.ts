import { useSyncExternalStore } from 'react'

export interface PlayerState {
  time: number
  isPlaying: boolean
  speed: number
  jumps: number
}

export interface ReplayPlayer {
  duration: number
  get: () => PlayerState
  subscribe: (listener: () => void) => () => void
  play: () => void
  pause: () => void
  toggle: () => void
  seek: (time: number) => void
  setSpeed: (speed: number) => void
}

export const REPLAY_SPEEDS = [0.5, 1, 1.5, 2] as const
const LONGEST_FRAME_SECONDS = 0.25

export function createReplayPlayer(duration: number, isPlaying = false): ReplayPlayer {
  let state: PlayerState = { time: 0, isPlaying: false, speed: 1, jumps: 0 }
  let frame: number | null = null
  let lastTime: number | null = null
  const listeners = new Set<() => void>()
  const update = (change: Partial<PlayerState>) => {
    state = { ...state, ...change }
    listeners.forEach((listener) => listener())
  }

  const stopClock = () => {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    lastTime = null
  }

  const advance = (now: number) => {
    const elapsed = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, LONGEST_FRAME_SECONDS)
    lastTime = now
    const time = Math.min(duration, state.time + elapsed * state.speed)
    if (time >= duration) {
      stopClock()
      update({ time, isPlaying: false })
      return
    }
    frame = requestAnimationFrame(advance)
    update({ time })
  }

  const play = () => {
    if (state.isPlaying) return
    frame = requestAnimationFrame(advance)
    update({ isPlaying: true, time: state.time >= duration ? 0 : state.time, jumps: state.jumps + 1 })
  }

  const pause = () => {
    if (!state.isPlaying) return
    stopClock()
    update({ isPlaying: false })
  }

  if (isPlaying) state = { ...state, isPlaying: true }
  return {
    duration,
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      if (state.isPlaying && frame === null) frame = requestAnimationFrame(advance)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) stopClock()
      }
    },
    play,
    pause,
    toggle: () => (state.isPlaying ? pause() : play()),
    seek: (time) => update({ time: Math.min(Math.max(time, 0), duration), jumps: state.jumps + 1 }),
    setSpeed: (speed) => update({ speed }),
  }
}

export function usePlayerValue<T>(player: ReplayPlayer, read: (state: PlayerState) => T): T {
  const readCurrent = () => read(player.get())
  return useSyncExternalStore(player.subscribe, readCurrent, readCurrent)
}
