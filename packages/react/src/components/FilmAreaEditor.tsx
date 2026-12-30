import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { Rect, Size } from '../model/minimap'

const MIN_SIZE = 0.08
const KEY_STEP = 0.02
const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 }
const CORNERS = [
  { x: 0, y: 0, className: '-top-2.5 -left-2.5 cursor-nwse-resize' },
  { x: 1, y: 0, className: '-top-2.5 -right-2.5 cursor-nesw-resize' },
  { x: 0, y: 1, className: '-bottom-2.5 -left-2.5 cursor-nesw-resize' },
  { x: 1, y: 1, className: '-right-2.5 -bottom-2.5 cursor-nwse-resize' },
] as const
const ARROWS: Record<string, { dx: number; dy: number }> = {
  ArrowLeft: { dx: -KEY_STEP, dy: 0 },
  ArrowRight: { dx: KEY_STEP, dy: 0 },
  ArrowUp: { dx: 0, dy: -KEY_STEP },
  ArrowDown: { dx: 0, dy: KEY_STEP },
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const toWholePercent = (value: number) => Math.round(value * 100)
const percent = (value: number) => `${value * 100}%`

export function moveArea(area: Rect, dx: number, dy: number): Rect {
  return { ...area, x: clamp(area.x + dx, 0, 1 - area.width), y: clamp(area.y + dy, 0, 1 - area.height) }
}

export function resizeArea(area: Rect, corner: { x: number; y: number }, dx: number, dy: number): Rect {
  const right = area.x + area.width
  const bottom = area.y + area.height
  const x = corner.x === 0 ? clamp(area.x + dx, 0, right - MIN_SIZE) : area.x
  const y = corner.y === 0 ? clamp(area.y + dy, 0, bottom - MIN_SIZE) : area.y
  return {
    x,
    y,
    width: corner.x === 0 ? right - x : clamp(area.width + dx, MIN_SIZE, 1 - area.x),
    height: corner.y === 0 ? bottom - y : clamp(area.height + dy, MIN_SIZE, 1 - area.y),
  }
}

interface Drag {
  start: { x: number; y: number }
  screen: Size
  from: Rect
  corner: { x: number; y: number } | null
}

export function FilmAreaEditor({
  picture,
  film,
  area,
  hintId,
  onChange,
  onDone,
}: {
  picture: Rect
  film: Size
  area: Rect | null
  hintId?: string
  onChange: (area: Rect) => void
  onDone: () => void
}) {
  const t = useViewerText()
  const [drag, setDrag] = useState<Drag | null>(null)
  const [draft, setDraft] = useState<Rect | null>(null)
  const shown = draft ?? area ?? WHOLE

  const start = (event: PointerEvent<HTMLElement>, corner: Drag['corner']) => {
    const screen = event.currentTarget.closest('[data-film-picture]')?.getBoundingClientRect()
    if (!screen || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ start: { x: event.clientX, y: event.clientY }, screen, from: shown, corner })
  }
  const move = (event: PointerEvent<HTMLElement>) => {
    if (!drag) return
    const dx = (event.clientX - drag.start.x) / drag.screen.width
    const dy = (event.clientY - drag.start.y) / drag.screen.height
    setDraft(drag.corner ? resizeArea(drag.from, drag.corner, dx, dy) : moveArea(drag.from, dx, dy))
  }
  const stop = () => {
    if (draft) onChange(draft)
    setDrag(null)
    setDraft(null)
  }
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      onDone()
      return
    }
    const arrow = ARROWS[event.key]
    if (!arrow) return
    event.preventDefault()
    event.stopPropagation()
    onChange(event.shiftKey ? resizeArea(shown, { x: 1, y: 1 }, arrow.dx, arrow.dy) : moveArea(shown, arrow.dx, arrow.dy))
  }

  return (
    <div
      data-film-picture
      className="absolute touch-none"
      style={{
        left: percent(picture.x / film.width),
        top: percent(picture.y / film.height),
        width: percent(picture.width / film.width),
        height: percent(picture.height / film.height),
      }}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg">
        <div className="absolute rounded-md shadow-[0_0_0_9999px_rgb(0_0_0/0.5)]" style={boxStyle(shown)} />
      </div>
      <span aria-live="polite" className="sr-only">
        {t('areaPlace', {
          left: toWholePercent(shown.x),
          top: toWholePercent(shown.y),
          width: toWholePercent(shown.width),
          height: toWholePercent(shown.height),
        })}
      </span>
      <button
        type="button"
        autoFocus
        aria-label={t('area')}
        aria-describedby={hintId}
        data-film-area
        onPointerDown={(event) => start(event, null)}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
        onKeyDown={handleKeyDown}
        className="absolute cursor-move touch-none rounded-md border-2 border-primary outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        style={boxStyle(shown)}
      >
        {CORNERS.map(({ className, ...corner }) => (
          <span
            key={`${corner.x}${corner.y}`}
            aria-hidden
            data-film-corner={`${corner.x}${corner.y}`}
            onPointerDown={(event) => start(event, corner)}
            className={cn('absolute grid size-5 touch-none place-items-center before:absolute before:-inset-2', className)}
          >
            <span className="size-3 rounded-full border-2 border-primary bg-background" />
          </span>
        ))}
      </button>
    </div>
  )
}

function boxStyle({ x, y, width, height }: Rect) {
  return { left: percent(x), top: percent(y), width: percent(width), height: percent(height) }
}
