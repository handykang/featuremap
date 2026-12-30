import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { momentAt, settle, settledAt } from '../../model/story-film'
import { createFilmPainter, type FilmLook, type FilmPainter } from '../film/painter'

const MAX_PREVIEW_SCALE = 2

export interface FilmPlayer {
  canvasRef: RefObject<HTMLCanvasElement | null>
  index: number
  isPlaying: boolean
  setPlaying: (isPlaying: boolean) => void
  goTo: (index: number) => void
}

function usePixelWidth(canvasRef: RefObject<HTMLCanvasElement | null>): number {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const measure = () => setWidth(Math.round(canvas.clientWidth * window.devicePixelRatio))
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    measure()
    return () => observer.disconnect()
  }, [canvasRef])
  return width
}

export function useFilmPlayer(look: FilmLook | null, { startsPlaying, isShowingWhole }: { startsPlaying: boolean; isShowingWhole: boolean }): FilmPlayer {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pixelWidth = usePixelWidth(canvasRef)
  const [isPlaying, setPlaying] = useState(startsPlaying)
  const [index, setIndex] = useState(0)
  const [jumpCount, setJumpCount] = useState(0)
  const scenesPassed = useRef<number | null>(null)
  const isMoving = isPlaying && !isShowingWhole

  const goTo = useCallback(
    (next: number) => {
      if (!look) return
      const { film } = look
      scenesPassed.current = (isMoving ? next * film.sceneSeconds : settledAt(film, next)) / film.sceneSeconds
      setJumpCount((count) => count + 1)
    },
    [look, isMoving],
  )

  const paintedLook = useRef<{ look: FilmLook; pixelWidth: number; painter: FilmPainter } | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!look || !canvas || pixelWidth === 0) return
    const isNewLook = paintedLook.current?.look !== look
    if (isNewLook || paintedLook.current?.pixelWidth !== pixelWidth) {
      const scale = Math.min(MAX_PREVIEW_SCALE, pixelWidth / look.film.width)
      paintedLook.current = { look, pixelWidth, painter: createFilmPainter(look, scale, false, canvas) }
    }
    const { film } = look
    const painter = paintedLook.current!.painter
    scenesPassed.current ??= isMoving ? 0 : settledAt(film, 0) / film.sceneSeconds
    const place = Math.min(scenesPassed.current * film.sceneSeconds, film.seconds)
    let seconds = isNewLook && !isMoving ? settle(film, place) : place
    scenesPassed.current = seconds / (film.sceneSeconds || 1)
    const show = () => {
      painter.paint(seconds, isShowingWhole)
      setIndex(momentAt(film, seconds).index)
    }
    show()
    if (!isMoving) return

    let frame = 0
    let previous: number | null = null
    const advance = (now: number) => {
      const position = (scenesPassed.current ?? 0) * film.sceneSeconds
      seconds = (position + (now - (previous ?? now)) / 1000) % film.seconds
      previous = now
      scenesPassed.current = seconds / film.sceneSeconds
      show()
      frame = requestAnimationFrame(advance)
    }
    frame = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(frame)
  }, [look, pixelWidth, isMoving, isShowingWhole, jumpCount])

  return { canvasRef, index, isPlaying, setPlaying, goTo }
}
