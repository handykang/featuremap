import { useEffect, useState, type RefObject } from 'react'
import { momentAt, type ReplayTimeline } from '../../model/replay-timeline'
import type { ReplayPlayer } from './use-replay-player'

const PLAYING_DRIFT_SECONDS = 0.25
const PAUSED_DRIFT_SECONDS = 0.01
const LAST_FRAME_SECONDS = 0.04
const SLOWEST_RATE = 0.0625
const FASTEST_RATE = 16

export function useVideoSource(url: string | null): string | null {
  const [source, setSource] = useState<string | null>(null)
  useEffect(() => {
    if (!url) return
    const request = new AbortController()
    let objectUrl: string | null = null
    fetch(url, { signal: request.signal })
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob)
        setSource(objectUrl)
      })
      .catch(() => {
        if (!request.signal.aborted) setSource(url)
      })
    return () => {
      request.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      setSource(null)
    }
  }, [url])
  return source
}

export function lastShowableTime(videoTime: number, videoLength: number): number {
  return Number.isFinite(videoLength) ? Math.min(videoTime, Math.max(0, videoLength - LAST_FRAME_SECONDS)) : videoTime
}

export function useSyncedVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  player: ReplayPlayer,
  timeline: ReplayTimeline,
  isLoaded: boolean,
): void {
  useEffect(() => {
    const video = videoRef.current
    if (!video || !isLoaded) return
    const sync = () => {
      const { time, isPlaying, speed } = player.get()
      const { videoTime, videoRate } = momentAt(timeline, time)
      const rate = videoRate * speed
      const target = lastShowableTime(videoTime, video.duration)
      const drift = Math.abs(video.currentTime - target)
      const canRun = isPlaying && rate >= SLOWEST_RATE && rate <= FASTEST_RATE
      if (canRun) {
        if (video.playbackRate !== rate) video.playbackRate = rate
        if (video.paused) void video.play().catch(() => undefined)
      } else if (!video.paused) video.pause()
      if (!video.seeking && drift > (canRun ? PLAYING_DRIFT_SECONDS : PAUSED_DRIFT_SECONDS)) video.currentTime = target
    }
    sync()
    const unsubscribe = player.subscribe(sync)
    video.addEventListener('seeked', sync)
    return () => {
      unsubscribe()
      video.removeEventListener('seeked', sync)
      video.pause()
    }
  }, [videoRef, player, timeline, isLoaded])
}

const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

export async function waitForVideoFrame(video: HTMLVideoElement): Promise<void> {
  while (video.seeking) await new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }))
  await nextPaint()
}
