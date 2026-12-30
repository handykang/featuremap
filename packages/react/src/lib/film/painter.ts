import type { Rect } from '../../model/minimap'
import { momentAt, type Film, type FilmFont, type FilmPicture, type FilmText, type MeasureFilmText } from '../../model/story-film'
import type { LoadedImages, StoryTheme } from '../story-image'

const FONT_STYLE: Record<FilmFont, { weight: number; size: number; isMono: boolean }> = {
  number: { weight: 700, size: 16, isMono: false },
  title: { weight: 700, size: 22, isMono: false },
  meta: { weight: 500, size: 14.5, isMono: false },
  code: { weight: 600, size: 14, isMono: true },
  action: { weight: 600, size: 17, isMono: false },
}
const STAGE_RADIUS = 14
const EMPTY_BAR_OPACITY = 0.4
const ACTION_RISE = 10

function fontOf(font: FilmFont, { sans, mono }: StoryTheme): string {
  const { weight, size, isMono } = FONT_STYLE[font]
  return `${weight} ${size}px ${isMono ? mono : sans}`
}

export function createFilmMeasure(context: CanvasRenderingContext2D, theme: StoryTheme): MeasureFilmText {
  return (text, font) => {
    context.font = fontOf(font, theme)
    return context.measureText(text).width
  }
}

export async function loadFilmFonts(theme: StoryTheme, text: string): Promise<void> {
  const fonts = (Object.keys(FONT_STYLE) as FilmFont[]).map((font) => fontOf(font, theme))
  await Promise.allSettled(fonts.map((font) => document.fonts?.load(font, text)))
}

export interface FilmLook {
  film: Film
  images: LoadedImages
  theme: StoryTheme
}

export interface FilmPainter {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  paint: (seconds: number, isShowingWhole?: boolean) => void
}

function contextOf(canvas: HTMLCanvasElement, isReadBack: boolean): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: isReadBack })
  if (!context) throw new Error('This browser cannot draw on a canvas')
  return context
}

function between(from: Rect, to: Rect, share: number): Rect {
  const mix = (a: number, b: number) => a + (b - a) * share
  return { x: mix(from.x, to.x), y: mix(from.y, to.y), width: mix(from.width, to.width), height: mix(from.height, to.height) }
}

function overlap(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y }
}

function roundedPath(context: CanvasRenderingContext2D, { x, y, width, height }: Rect, radius: number) {
  context.beginPath()
  context.roundRect(x, y, width, height, radius)
}

function writeTexts(context: CanvasRenderingContext2D, texts: readonly FilmText[], theme: StoryTheme) {
  context.textBaseline = 'middle'
  for (const { text, x, y, font, ink, align } of texts) {
    context.font = fontOf(font, theme)
    context.fillStyle = theme.ink[ink]
    context.textAlign = align
    context.fillText(text, x, y)
  }
}

function drawFrame(context: CanvasRenderingContext2D, frame: Rect, theme: StoryTheme) {
  roundedPath(context, frame, STAGE_RADIUS)
  context.strokeStyle = theme.frameBorder
  context.lineWidth = 1
  context.stroke()
}

function drawPicture(context: CanvasRenderingContext2D, { image, box, whole, enlarged }: FilmPicture, zoom: number, { images, theme }: FilmLook) {
  const loaded = image ? images.get(image) : undefined
  if (!loaded || !whole) {
    roundedPath(context, box, STAGE_RADIUS)
    context.fillStyle = theme.background
    context.fill()
    drawFrame(context, box, theme)
    return
  }
  const placed = enlarged ? between(whole, enlarged, zoom) : whole
  const shown = overlap(placed, box)
  context.save()
  roundedPath(context, shown, STAGE_RADIUS)
  context.clip()
  context.drawImage(loaded, placed.x, placed.y, placed.width, placed.height)
  context.restore()
  drawFrame(context, shown, theme)
}

interface StageLayer {
  context: CanvasRenderingContext2D
  shows: string
}

export function createFilmPainter(look: FilmLook, scale: number, isReadBack = false, canvas = document.createElement('canvas')): FilmPainter {
  const { film, theme } = look
  const width = Math.round(film.width * scale)
  const height = Math.round(film.height * scale)
  canvas.width = width
  canvas.height = height
  const context = contextOf(canvas, isReadBack)
  context.imageSmoothingQuality = 'high'

  const layers = [0, 1].map((): StageLayer => {
    const layer = document.createElement('canvas')
    layer.width = width
    layer.height = height
    const layerContext = contextOf(layer, isReadBack)
    layerContext.imageSmoothingQuality = 'high'
    return { context: layerContext, shows: '' }
  })

  const stageOf = (index: number, zoom: number): HTMLCanvasElement => {
    const layer = layers[index % layers.length]!
    const shows = `${index}:${zoom}`
    if (layer.shows === shows) return layer.context.canvas
    const scene = film.scenes[index]!
    layer.context.setTransform(scale, 0, 0, scale, 0, 0)
    layer.context.fillStyle = theme.frameFill
    layer.context.fillRect(0, 0, film.width, film.height)
    for (const picture of scene.pictures) drawPicture(layer.context, picture, zoom, look)
    writeTexts(layer.context, scene.stageTexts, theme)
    layer.shows = shows
    return layer.context.canvas
  }

  const drawStage = (index: number, zoom: number, opacity: number) => {
    context.save()
    context.beginPath()
    context.rect(film.stage.x - 1, film.stage.y - 1, film.stage.width + 2, film.stage.height + 2)
    context.clip()
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.globalAlpha = opacity
    context.drawImage(stageOf(index, zoom), 0, 0)
    context.restore()
  }

  const drawAction = (index: number, opacity: number) => {
    const action = film.scenes[index]?.action
    if (!action || opacity === 0) return
    const y = action.plate.y + ACTION_RISE * (1 - opacity)
    context.save()
    context.globalAlpha = opacity
    context.shadowColor = 'rgb(0 0 0 / 0.35)'
    context.shadowBlur = 20 * scale
    context.shadowOffsetY = 6 * scale
    roundedPath(context, { ...action.plate, y }, action.plate.height / 2)
    context.fillStyle = theme.numberFill
    context.fill()
    context.shadowColor = 'transparent'
    writeTexts(
      context,
      [{ text: action.text, x: action.plate.x + action.plate.width / 2, y: y + action.plate.height / 2 + 0.5, font: 'action', ink: 'onNumber', align: 'center' }],
      theme,
    )
    context.restore()
  }

  const drawBars = (current: number, progress: number) => {
    film.bars.forEach((bar, index) => {
      const share = index < current ? 1 : index > current ? 0 : progress
      context.save()
      roundedPath(context, bar, bar.height / 2)
      context.clip()
      context.globalAlpha = EMPTY_BAR_OPACITY
      context.fillStyle = theme.line
      context.fillRect(bar.x, bar.y, bar.width, bar.height)
      context.globalAlpha = 1
      context.fillStyle = theme.numberFill
      context.fillRect(bar.x, bar.y, bar.width * share, bar.height)
      context.restore()
    })
  }

  return {
    canvas,
    context,
    paint: (seconds, isShowingWhole = false) => {
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.fillStyle = theme.frameFill
      context.fillRect(0, 0, film.width, film.height)
      if (film.scenes.length === 0) return
      const { index, progress, ...moment } = momentAt(film, seconds)
      const { fade, zoom, action } = isShowingWhole ? { fade: 1, zoom: 0, action: 0 } : moment
      if (fade < 1) drawStage(index - 1, 1, 1)
      drawStage(index, zoom, fade)
      const { x, y, radius } = film.numberCircle
      context.beginPath()
      context.arc(x, y, radius, 0, Math.PI * 2)
      context.fillStyle = theme.numberFill
      context.fill()
      writeTexts(context, film.scenes[index]!.texts, theme)
      drawAction(index, action)
      drawBars(index, progress)
    },
  }
}
