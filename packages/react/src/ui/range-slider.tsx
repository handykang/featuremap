import { useRef, type ChangeEvent, type CSSProperties, type PointerEvent } from 'react'
import { cn } from '../lib/utils'

export interface RangeSliderProps {
  value: number
  max: number
  restingValue: number
  marks: ReadonlyArray<{ at: number; label: string }>
  ariaLabel: string
  valueText: string
  onChange: (value: number) => void
  className?: string
}

const THUMB_WIDTH = 20
const RESTING_REACH = 1

const TRACK =
  '[&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--primary)_var(--filled),var(--input)_var(--filled))] [&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-input [&::-moz-range-progress]:h-1.5 [&::-moz-range-progress]:rounded-full [&::-moz-range-progress]:bg-primary'
const THUMB =
  '[&::-webkit-slider-thumb]:-mt-[7px] [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-primary [&::-moz-range-thumb]:bg-white'

export function RangeSlider({ value, max, restingValue, marks, ariaLabel, valueText, onChange, className }: RangeSliderProps) {
  const pointerX = useRef<number | null>(null)
  const followPointer = ({ clientX, buttons }: PointerEvent) => {
    pointerX.current = buttons === 0 ? null : clientX
  }
  const letGo = () => {
    pointerX.current = null
  }
  const pick = ({ target }: ChangeEvent<HTMLInputElement>) => {
    const { left, width } = target.getBoundingClientRect()
    const pointed = pointerX.current === null ? null : ((pointerX.current - left - THUMB_WIDTH / 2) / Math.max(1, width - THUMB_WIDTH)) * max
    const isNearRest = pointed !== null && Math.abs(pointed - restingValue) < RESTING_REACH
    onChange(isNearRest ? restingValue : target.valueAsNumber)
  }
  const placeOf = (at: number) => `calc(${THUMB_WIDTH / 2}px + (100% - ${THUMB_WIDTH}px) * ${at / max})`
  return (
    <div className={className}>
      <input
        type="range"
        value={value}
        min={0}
        max={max}
        step={1}
        aria-label={ariaLabel}
        aria-valuetext={valueText}
        onPointerDown={followPointer}
        onPointerMove={followPointer}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onChange={pick}
        style={{ '--filled': placeOf(value) } as CSSProperties}
        className={cn(
          'block h-6 w-full cursor-pointer appearance-none rounded-full bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring',
          TRACK,
          THUMB,
        )}
      />
      <div aria-hidden className="relative h-6 text-[11px] text-muted-foreground tabular-nums">
        {marks.map(({ at, label }) => (
          <span key={label} className="absolute flex -translate-x-1/2 flex-col items-center gap-0.5" style={{ left: placeOf(at) }}>
            <span className={cn('h-1 w-px bg-border-strong', at === restingValue && 'w-0.5 bg-primary')} />
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}
