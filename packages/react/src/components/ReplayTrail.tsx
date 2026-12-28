import type { ReactNode } from 'react'
import type { ReplaySession } from '../lib/hooks/use-replay-session'
import { usePlayerValue } from '../lib/hooks/use-replay-player'
import type { CanvasLayout } from '../model/canvas-layout'
import type { Easing } from '../model/replay-easing'
import { sceneAt, type ReplayFraming, type ReplayTrack } from '../model/replay-scene'
import { momentAt } from '../model/replay-timeline'
import type { Point } from '../model/rounded-path'

export interface ReplayLayerProps {
  session: ReplaySession
  track: ReplayTrack
  framing: ReplayFraming
  ease: Easing
}

const LINE = { fill: 'none', strokeWidth: 3.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const pathThrough = (points: readonly Point[]) => points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ')

function useReplayScene({ session, track, framing, ease }: ReplayLayerProps) {
  const time = usePlayerValue(session.player, (state) => state.time)
  return sceneAt(track, framing, momentAt(session.timeline, time), ease)
}

export function ReplayTrail({ layout, ...layer }: ReplayLayerProps & { layout: CanvasLayout }): ReactNode {
  const { trails } = useReplayScene(layer)
  return (
    <svg
      aria-hidden
      width={layout.width}
      height={layout.height}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className="pointer-events-none absolute inset-0"
    >
      {layer.track.routes.map(({ connection, isConnected }, index) =>
        isConnected ? <path key={index} {...LINE} d={pathThrough(connection)} className="stroke-(--fm-line)/25" /> : null,
      )}
      {trails.map((points, index) =>
        layer.track.routes[index]?.isConnected ? (
          <path key={index} {...LINE} data-replay-trail="" d={pathThrough(points)} className="stroke-(--fm-line)" />
        ) : null,
      )}
    </svg>
  )
}

export function ReplayDot(layer: ReplayLayerProps): ReactNode {
  const { dot } = useReplayScene(layer)
  return (
    <span
      aria-hidden
      data-replay-dot=""
      className="pointer-events-none absolute top-0 left-0 z-20 -mt-3 -ml-3 size-6 rounded-full border-[5px] border-card bg-(--fm-line) shadow-[0_0_0_5px_color-mix(in_srgb,var(--fm-glow)_28%,transparent),0_4px_12px_rgb(0_0_0/0.25)]"
      style={{ transform: `translate(${dot.x}px, ${dot.y}px)` }}
    />
  )
}
