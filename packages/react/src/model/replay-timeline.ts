import type { ReplayStep } from '@featuremap/schema/browser'

export type ReplaySegment = {
  start: number
  end: number
  videoStart: number
  videoEnd: number
} & (
  | { kind: 'intro' | 'step' | 'outro'; step: number }
  | { kind: 'wait' | 'travel'; step: number; nextStep: number }
)

export interface ReplayTimeline {
  segments: readonly ReplaySegment[]
  stepStarts: readonly number[]
  duration: number
}

export interface ReplayMoment {
  segment: ReplaySegment
  progress: number
  step: number
  videoTime: number
  videoRate: number
}

export const INTRO_SECONDS = 1.6
export const TRAVEL_SECONDS = 1.4
export const OUTRO_SECONDS = 2
const LONGEST_WAIT_SECONDS = 0.6
const RESTART_STEP_AFTER_SECONDS = 1

type SegmentPlan = ReplaySegment extends infer Segment ? (Segment extends unknown ? Omit<Segment, 'start' | 'end'> & { length: number } : never) : never

function planSegments(steps: readonly ReplayStep[]): SegmentPlan[] {
  const first = steps[0]
  const last = steps.at(-1)
  if (!first || !last) return []
  const middle = steps.flatMap((current, step): SegmentPlan[] => {
    const own: SegmentPlan = {
      kind: 'step',
      step,
      length: current.endsAt - current.startsAt,
      videoStart: current.startsAt,
      videoEnd: current.endsAt,
    }
    const next = steps[step + 1]
    if (!next) return [own]
    const isTravel = next.card !== current.card
    const gap = next.startsAt - current.endsAt
    return [
      own,
      {
        kind: isTravel ? 'travel' : 'wait',
        step,
        nextStep: step + 1,
        length: isTravel ? TRAVEL_SECONDS : Math.min(gap, LONGEST_WAIT_SECONDS),
        videoStart: current.endsAt,
        videoEnd: next.startsAt,
      },
    ]
  })
  return [
    { kind: 'intro', step: 0, length: INTRO_SECONDS, videoStart: first.startsAt, videoEnd: first.startsAt },
    ...middle,
    { kind: 'outro', step: steps.length - 1, length: OUTRO_SECONDS, videoStart: last.endsAt, videoEnd: last.endsAt },
  ]
}

export function buildReplayTimeline(steps: readonly ReplayStep[]): ReplayTimeline {
  const segments: ReplaySegment[] = []
  let clock = 0
  for (const { length, ...segment } of planSegments(steps)) {
    segments.push({ ...segment, start: clock, end: clock + length })
    clock += length
  }
  const stepStarts = segments.flatMap(({ kind, start }) => (kind === 'step' ? [start] : []))
  return { segments, stepStarts, duration: clock }
}

export function momentAt({ segments, duration }: ReplayTimeline, time: number): ReplayMoment {
  const clamped = Math.min(Math.max(time, 0), duration)
  const segment = segments.find(({ end }) => clamped < end) ?? segments.at(-1)
  if (!segment) throw new RangeError('a replay needs at least one step')
  const length = segment.end - segment.start
  const progress = length > 0 ? (clamped - segment.start) / length : 1
  const videoLength = segment.videoEnd - segment.videoStart
  const isPastHalfway = progress >= 0.5
  return {
    segment,
    progress,
    step: 'nextStep' in segment && isPastHalfway ? segment.nextStep : segment.step,
    videoTime: segment.videoStart + videoLength * progress,
    videoRate: length > 0 ? videoLength / length : 0,
  }
}

export function stepProgress({ stepStarts, duration }: ReplayTimeline, step: number, time: number): number {
  const start = step === 0 ? 0 : (stepStarts[step] ?? duration)
  const end = stepStarts[step + 1] ?? duration
  return end > start ? Math.min(1, Math.max(0, (time - start) / (end - start))) : 0
}

export function stepSeconds({ stepStarts, duration }: ReplayTimeline, step: number): number {
  return (stepStarts[step + 1] ?? duration) - (step === 0 ? 0 : (stepStarts[step] ?? duration))
}

export function neighborStepTime({ stepStarts, duration }: ReplayTimeline, time: number, direction: 1 | -1): number {
  if (direction === 1) return stepStarts.find((start, step) => step > 0 && start > time + 0.01) ?? duration
  return stepStarts.findLast((start) => start < time - RESTART_STEP_AFTER_SECONDS) ?? 0
}

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
