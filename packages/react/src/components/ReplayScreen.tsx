import type { Meta } from '@featuremap/schema/browser'
import { Files, TextCursorInput } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useCameraValue, type CameraController } from '../lib/hooks/use-canvas-camera'
import { usePlayerValue } from '../lib/hooks/use-replay-player'
import type { ReplayControls } from '../lib/hooks/use-replay-session'
import { useSyncedVideo, useVideoSource, waitForVideoFrame } from '../lib/hooks/use-replay-video'
import { useViewSettings } from '../lib/view-settings'
import { MapText } from '../lib/map-text'
import { cn } from '../lib/utils'
import { pointerAt, type ReplayInput, type ReplayPointer } from '../model/replay-pointer'
import { placeScreen, pointerScale, sceneAt, SCREEN_HEADER_HEIGHT } from '../model/replay-scene'
import { momentAt } from '../model/replay-timeline'
import { CardThumbnail } from './CardThumbnail'
import type { ReplayLayerProps } from './ReplayTrail'

export interface ReplayScreenProps extends ReplayLayerProps {
  meta: Meta
  camera: CameraController
  resolveImageUrl?: (path: string) => string
  onReady?: (controls: ReplayControls) => void
}

export function ReplayScreen({ session, track, framing, ease, meta, camera, resolveImageUrl, onReady }: ReplayScreenProps) {
  const { replay, timeline, player } = session
  const { areCodesShown } = useViewSettings()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isLoaded, setIsLoaded] = useState(false)
  const source = useVideoSource(resolveImageUrl?.(replay.video) ?? null)
  useSyncedVideo(videoRef, player, timeline, isLoaded)

  const time = usePlayerValue(player, (state) => state.time)
  const view = useCameraValue(camera, (current) => current)
  const moment = momentAt(timeline, time)
  const scene = sceneAt(track, framing, moment, ease)
  const { x, y, pointerX } = placeScreen(framing, view, scene.anchor)
  const pointer = pointerAt(replay.steps, moment.step, moment.videoTime, ease)
  const { card } = track.stops[track.stopOfStep[moment.step] ?? 0]!

  useEffect(() => {
    const video = videoRef.current
    if (!isLoaded || !video) return
    onReady?.({
      duration: timeline.duration,
      showFrame: (seconds) => {
        flushSync(() => player.seek(seconds))
        return waitForVideoFrame(video)
      },
    })
  }, [isLoaded, onReady, player, timeline])

  return (
    <div
      data-canvas-ui="true"
      data-testid="replay-screen"
      onClick={player.toggle}
      className={cn('absolute top-0 left-0 z-20 cursor-pointer', scene.presence === 0 && 'invisible')}
      style={{
        width: framing.screen.width,
        height: framing.screen.height,
        opacity: scene.presence,
        transformOrigin: `${pointerX}px 100%`,
        transform: `translate(${x}px, ${y}px) scale(${0.94 + 0.06 * scene.presence})`,
      }}
    >
      <span
        aria-hidden
        className="absolute -bottom-[7px] size-3.5 -translate-x-1/2 rotate-45 rounded-[3px] border-r border-b border-border-strong bg-card"
        style={{ left: pointerX }}
      />
      <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-border-strong bg-card shadow-[0_24px_60px_-18px_rgb(0_0_0/0.4)]">
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-3.5" style={{ height: SCREEN_HEADER_HEIGHT }}>
          {areCodesShown && card.code && (
            <span className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-foreground">
              {card.code}
            </span>
          )}
          <span className="min-w-16 flex-1 truncate text-[13px] font-semibold tracking-tight text-foreground"><MapText>{card.title}</MapText></span>
          {pointer.input && <InputChip input={pointer.input} />}
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden bg-muted">
          {!isLoaded && (
            <CardThumbnail meta={meta} card={card} resolveImageUrl={resolveImageUrl} className="h-full rounded-none border-0" />
          )}
          {source && (
            <video
              ref={videoRef}
              src={source}
              muted
              playsInline
              preload="auto"
              tabIndex={-1}
              aria-label={replay.title}
              onLoadedData={() => setIsLoaded(true)}
              className={cn('absolute inset-0 size-full object-cover', !isLoaded && 'opacity-0')}
            />
          )}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0" style={{ top: SCREEN_HEADER_HEIGHT }}>
        <PointerMark pointer={pointer} scale={pointerScale(framing.screen.width)} />
      </div>
    </div>
  )
}

function PointerMark({ pointer: { position, isCursorVisible, pressProgress }, scale }: { pointer: ReplayPointer; scale: number }) {
  return (
    <div
      aria-hidden
      data-replay-pointer=""
      className="absolute size-0"
      style={{ left: `${position.x * 100}%`, top: `${position.y * 100}%`, transform: `scale(${scale})` }}
    >
      {pressProgress !== null && (
        <span
          data-replay-press=""
          className="absolute -top-6 -left-6 size-12 rounded-full border-[3px] border-(--fm-line) bg-(--fm-line)/15"
          style={{ opacity: 1 - pressProgress ** 2, transform: `scale(${0.35 + 0.75 * pressProgress})` }}
        />
      )}
      <svg
        width="22"
        height="26"
        viewBox="0 0 22 26"
        className={cn('absolute -top-0.5 -left-0.5 max-w-none drop-shadow-md', !isCursorVisible && 'opacity-0')}
      >
        <path
          d="M2 2v18.5l4.9-4.4 3.1 7.3 3.6-1.5-3.1-7.2 6.7-.5z"
          strokeWidth="1.6"
          strokeLinejoin="round"
          className="fill-zinc-950 stroke-white"
        />
      </svg>
    </div>
  )
}

function InputChip({ input }: { input: ReplayInput }) {
  const Icon = input.kind === 'text' ? TextCursorInput : Files
  return (
    <span
      data-testid="replay-input"
      className="flex h-7 max-w-[65%] shrink-0 items-center gap-1.5 rounded-full bg-primary px-2.5 text-[13px] font-semibold whitespace-nowrap text-primary-foreground"
    >
      <Icon className="size-3.5 shrink-0" />
      {input.kind === 'text' ? (
        <span className="flex min-w-0 justify-end overflow-hidden">
          <span>{input.text}</span>
        </span>
      ) : (
        <span className="truncate">{input.first}</span>
      )}
      {input.kind === 'files' && input.more > 0 && <span className="opacity-75">+{input.more}</span>}
    </span>
  )
}
