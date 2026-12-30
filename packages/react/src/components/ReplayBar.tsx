import { ChevronLeft, ChevronRight, Pause, Play, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { REPLAY_SPEEDS, usePlayerValue, type ReplayPlayer } from '../lib/hooks/use-replay-player'
import type { ReplaySession } from '../lib/hooks/use-replay-session'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { acceptsCanvasShortcut } from '../model/canvas-shortcuts'
import { neighborSpeed, pressesFocusedButton, resolveReplayShortcut, type ReplayShortcut } from '../model/replay-shortcuts'
import { formatClock, momentAt, neighborStepTime, stepProgress, stepSeconds } from '../model/replay-timeline'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { Tooltip } from '../ui/tooltip'

export interface ReplayBarProps {
  session: ReplaySession
  areShortcutsEnabled: boolean
  isPresenting: boolean
  onClose: () => void
}

export function ReplayBar({ session, areShortcutsEnabled, isPresenting, onClose }: ReplayBarProps) {
  const t = useViewerText()
  const { replay, timeline, player } = session
  const barRef = useRef<HTMLDivElement>(null)
  const isPlaying = usePlayerValue(player, (state) => state.isPlaying)
  const step = usePlayerValue(player, ({ time }) => momentAt(timeline, time).step)
  const [hasPointerMoved, setHasPointerMoved] = useState(false)
  const goTo = (direction: 1 | -1) => player.seek(neighborStepTime(timeline, player.get().time, direction))

  useEffect(() => {
    if (!areShortcutsEnabled) return
    const run: Record<ReplayShortcut, () => void> = {
      toggle: player.toggle,
      'previous-step': () => player.seek(neighborStepTime(timeline, player.get().time, -1)),
      'next-step': () => player.seek(neighborStepTime(timeline, player.get().time, 1)),
      restart: () => player.seek(0),
      slower: () => player.setSpeed(neighborSpeed(REPLAY_SPEEDS, player.get().speed, -1)),
      faster: () => player.setSpeed(neighborSpeed(REPLAY_SPEEDS, player.get().speed, 1)),
      close: onClose,
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const shortcut = resolveReplayShortcut(event)
      const viewer = barRef.current?.closest('[data-featuremap-viewer]')
      if (!shortcut || !viewer || pressesFocusedButton(event) || !acceptsCanvasShortcut(event.target, viewer)) return
      event.preventDefault()
      run[shortcut]()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [areShortcutsEnabled, player, timeline, onClose])

  return (
    <div
      ref={barRef}
      data-canvas-ui="true"
      className="pointer-events-none absolute inset-x-4 bottom-4 z-30 flex justify-center"
    >
      <div
        role="toolbar"
        aria-label={replay.title}
        onPointerMove={({ movementX, movementY }) => {
          if (movementX !== 0 || movementY !== 0) setHasPointerMoved(true)
        }}
        onMouseDown={(event) => event.preventDefault()}
        className="glass pointer-events-auto flex w-full touch-manipulation max-w-[880px] cursor-default flex-col gap-1 rounded-2xl p-1.5 @min-[900px]:h-14 @min-[900px]:flex-row @min-[900px]:items-center @min-[900px]:gap-3 @min-[900px]:px-2.5"
      >
        <div className="flex items-center gap-2 pl-2 @min-[900px]:contents">
          <p aria-live="polite" className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground @min-[900px]:order-2 @min-[900px]:w-[230px] @min-[900px]:flex-none @min-[900px]:pl-1">
            <span data-testid="replay-step" className="mr-2 font-mono text-[11.5px] tabular-nums text-muted-foreground">
              {step + 1}/{replay.steps.length}
            </span>
            <MapText>{replay.steps[step]?.title}</MapText>
          </p>
          <ReplayClock player={player} />
          {!isPresenting && <BarButton hasTooltip={hasPointerMoved} icon={X} label={t('closeReplay')} hint="Esc" onClick={onClose} className="@min-[900px]:order-6" />}
        </div>
        <div className="flex items-center gap-1 @min-[900px]:contents">
          {!isPresenting && (
            <div className="flex shrink-0 items-center @min-[900px]:order-1">
              <BarButton
                hasTooltip={hasPointerMoved}
                icon={isPlaying ? Pause : Play}
                label={isPlaying ? t('pause') : t('play')}
                hint="Space"
                isPrimary
                onClick={player.toggle}
              />
              <BarButton hasTooltip={hasPointerMoved} icon={ChevronLeft} label={t('previousStep')} hint="←" onClick={() => goTo(-1)} />
              <BarButton hasTooltip={hasPointerMoved} icon={ChevronRight} label={t('nextStep')} hint="→" onClick={() => goTo(1)} />
            </div>
          )}
          <div className="flex min-w-0 flex-1 items-center gap-1 px-1 @min-[900px]:order-3">
            {replay.steps.map(({ title }, index) => (
              <StepSegment
                key={index}
                session={session}
                step={index}
                label={`${index + 1}. ${title}`}
                isCurrent={index === step}
              />
            ))}
          </div>
          {!isPresenting && <SpeedMenu player={player} />}
        </div>
      </div>
    </div>
  )
}

function ReplayClock({ player }: { player: ReplayPlayer }) {
  const seconds = usePlayerValue(player, ({ time }) => Math.round(time))
  return (
    <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-muted-foreground @min-[900px]:order-4 @min-[900px]:pr-1">
      {formatClock(seconds)} / {formatClock(player.duration)}
    </span>
  )
}

function StepSegment({
  session: { timeline, player },
  step,
  label,
  isCurrent,
}: {
  session: ReplaySession
  step: number
  label: string
  isCurrent: boolean
}) {
  const progress = usePlayerValue(player, ({ time }) => stepProgress(timeline, step, time))
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={isCurrent ? 'step' : undefined}
      onClick={() => player.seek(timeline.stepStarts[step] ?? 0)}
      className="group flex h-8 min-w-2 cursor-pointer items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ flexGrow: stepSeconds(timeline, step), flexBasis: 0 }}
    >
      <span className="relative h-1.5 w-full overflow-hidden rounded-full bg-foreground/12 transition-[height] duration-150 group-hover:h-2.5 motion-reduce:transition-none">
        <span className="absolute inset-0 origin-left rounded-full bg-(--fm-line)" style={{ transform: `scaleX(${progress})` }} />
      </span>
    </button>
  )
}

function SpeedMenu({ player }: { player: ReplayPlayer }) {
  const t = useViewerText()
  const speed = usePlayerValue(player, (state) => state.speed)
  return (
    <div className="shrink-0 @min-[900px]:order-5">
      <DropdownMenu>
        <DropdownMenuTrigger>
          <button
            type="button"
            aria-label={t('speed', { speed })}
            className="h-8 min-w-11 rounded-lg px-1.5 text-center font-mono text-[11.5px] font-semibold tabular-nums text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted pointer-coarse:h-10"
          >
            {speed}×
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" sideOffset={12} className="min-w-24 bg-popover">
          <DropdownMenuRadioGroup value={String(speed)} onValueChange={(value) => player.setSpeed(Number(value))}>
            {REPLAY_SPEEDS.map((option) => (
              <DropdownMenuRadioItem key={option} value={String(option)} closeOnSelect className="tabular-nums">
                {option}×
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function BarButton({
  icon: Icon,
  label,
  hint,
  hasTooltip,
  isPrimary = false,
  className,
  onClick,
}: {
  icon: LucideIcon
  label: string
  hint: string
  hasTooltip: boolean
  isPrimary?: boolean
  className?: string
  onClick: () => void
}) {
  return (
    <span className={cn('inline-flex shrink-0', className)}>
      <Tooltip content={`${label} (${hint})`} side="top" disabled={!hasTooltip}>
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          className={cn(
            'inline-flex size-8 items-center justify-center rounded-lg outline-none transition-[background-color,color,scale] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.94] motion-reduce:transition-none pointer-coarse:size-10',
            isPrimary ? 'bg-primary text-primary-foreground' : 'text-secondary-foreground hover:bg-muted',
          )}
        >
          <Icon className={cn('size-4', isPrimary && 'fill-current')} />
        </button>
      </Tooltip>
    </span>
  )
}
