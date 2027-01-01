import type { Size } from '../model/minimap'
import type { StoryDrawing, StoryFont, StoryInk, MeasureText } from '../model/story-layout'
import type { StoryPanel } from '../model/storyline'

export type LoadedImages = ReadonlyMap<string, HTMLImageElement>

const MAX_SCALE = 3
const MAX_PIXELS = 16_000_000
const FRAME_RADIUS = 10
const PLATE_RADIUS = 10
const TURN_RADIUS = 8
const ARROW_SIZE = 5
const UNKNOWN_SIZE: Size = { width: 1280, height: 800 }

const FONT_STYLE: Record<StoryFont, { weight: number; size: number; isMono: boolean }> = {
  heading: { weight: 700, size: 17, isMono: false },
  title: { weight: 600, size: 14.5, isMono: false },
  meta: { weight: 600, size: 11.5, isMono: true },
  label: { weight: 600, size: 11.5, isMono: false },
  number: { weight: 700, size: 12, isMono: false },
}

export interface StoryTheme {
  background: string
  line: string
  frameFill: string
  frameBorder: string
  numberFill: string
  sans: string
  mono: string
  ink: Record<StoryInk, string>
}

const DIFF_INK = {
  light: { added: '#047857', changed: '#b45309', removed: '#be123c' },
  dark: { added: '#6ee7b7', changed: '#fcd34d', removed: '#fda4af' },
} as const

export function readStoryTheme(element: Element, mode: 'light' | 'dark'): StoryTheme {
  const style = getComputedStyle(element)
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    background: token('--card', '#ffffff'),
    line: mode === 'dark' ? '#71717a' : '#a1a1aa',
    frameFill: token('--muted', '#f4f5f7'),
    frameBorder: token('--border', '#e5e7eb'),
    numberFill: token('--primary', '#4f46e5'),
    sans: style.fontFamily || 'sans-serif',
    mono: '"JetBrains Mono", ui-monospace, "SF Mono", monospace',
    ink: {
      strong: token('--foreground', '#111827'),
      muted: token('--muted-foreground', '#6b7280'),
      onNumber: token('--primary-foreground', '#ffffff'),
      ...DIFF_INK[mode],
    },
  }
}

function fontOf(font: StoryFont, theme: StoryTheme): string {
  const { weight, size, isMono } = FONT_STYLE[font]
  return `${weight} ${size}px ${isMono ? theme.mono : theme.sans}`
}

export function createMeasure(context: CanvasRenderingContext2D, theme: StoryTheme): MeasureText {
  return (text, font) => {
    context.font = fontOf(font, theme)
    return context.measureText(text).width
  }
}

export async function loadStoryFonts(theme: StoryTheme, text: string): Promise<void> {
  const fonts = (Object.keys(FONT_STYLE) as StoryFont[]).map((font) => fontOf(font, theme))
  await Promise.allSettled(fonts.map((font) => document.fonts?.load(font, text)))
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Cannot read ${src}`))
    image.src = src
  })
}

async function loadPastStaleCache(src: string): Promise<HTMLImageElement> {
  const response = await fetch(src, { cache: 'reload' })
  if (!response.ok) throw new Error(`Cannot read ${src}`)
  const objectUrl = URL.createObjectURL(await response.blob())
  try {
    return await loadImageElement(objectUrl)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function loadReadableImage(src: string): Promise<HTMLImageElement | null> {
  try {
    return await loadImageElement(src)
  } catch {
    return loadPastStaleCache(src).catch(() => null)
  }
}

export type ImageCache = Map<string, Promise<HTMLImageElement | null>>

export async function loadPanelImages(
  panels: readonly StoryPanel[],
  resolveImageUrl: ((path: string) => string) | undefined,
  cache: ImageCache,
): Promise<{ images: LoadedImages; unreadableCount: number }> {
  const paths = [...new Set(panels.flatMap(({ frames }) => frames.flatMap(({ image }) => image ?? [])))]
  const images = new Map<string, HTMLImageElement>()
  await Promise.all(
    paths.map(async (path) => {
      const url = resolveImageUrl ? resolveImageUrl(path) : path
      const loading = cache.get(url) ?? loadReadableImage(url)
      cache.set(url, loading)
      const image = await loading
      if (image) images.set(path, image)
    }),
  )
  return { images, unreadableCount: paths.length - images.size }
}

export function sizeOfImage({ naturalWidth, naturalHeight }: HTMLImageElement): Size {
  return naturalWidth > 0 && naturalHeight > 0 ? { width: naturalWidth, height: naturalHeight } : UNKNOWN_SIZE
}

export function chooseImageScale({ width, height }: Size): number {
  return Math.min(MAX_SCALE, Math.sqrt(MAX_PIXELS / (width * height)))
}

export function drawStory(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  drawing: StoryDrawing,
  images: LoadedImages,
  theme: StoryTheme,
): void {
  const scale = chooseImageScale(drawing)
  canvas.width = Math.round(drawing.width * scale)
  canvas.height = Math.round(drawing.height * scale)
  context.setTransform(scale, 0, 0, scale, 0, 0)
  context.imageSmoothingQuality = 'high'
  context.fillStyle = theme.background
  context.fillRect(0, 0, drawing.width, drawing.height)

  for (const frame of drawing.frames) {
    context.save()
    context.beginPath()
    context.roundRect(frame.x, frame.y, frame.width, frame.height, FRAME_RADIUS)
    context.fillStyle = theme.frameFill
    context.fill()
    context.clip()
    const image = frame.image ? images.get(frame.image) : undefined
    if (image && frame.imageRect) {
      const { x, y, width, height } = frame.imageRect
      context.drawImage(image, x, y, width, height)
    }
    context.restore()
    context.beginPath()
    context.roundRect(frame.x, frame.y, frame.width, frame.height, FRAME_RADIUS)
    context.strokeStyle = theme.frameBorder
    context.lineWidth = 1
    context.stroke()
  }

  for (const { points, isConnected } of drawing.connectors) {
    const [start, ...rest] = points
    const end = rest.at(-1)
    if (!start || !end) continue
    context.beginPath()
    context.moveTo(start.x, start.y)
    rest.forEach((point, index) => {
      const next = rest[index + 1]
      if (next) context.arcTo(point.x, point.y, next.x, next.y, TURN_RADIUS)
      else context.lineTo(point.x, point.y)
    })
    context.strokeStyle = theme.line
    context.lineWidth = 1.75
    context.setLineDash(isConnected ? [] : [4, 4])
    context.stroke()
    context.setLineDash([])
    context.beginPath()
    context.moveTo(end.x + 1, end.y)
    context.lineTo(end.x - ARROW_SIZE * 1.4, end.y - ARROW_SIZE)
    context.lineTo(end.x - ARROW_SIZE * 1.4, end.y + ARROW_SIZE)
    context.closePath()
    context.fillStyle = theme.line
    context.fill()
  }

  for (const plate of drawing.labelPlates) {
    context.beginPath()
    context.roundRect(plate.x, plate.y, plate.width, plate.height, PLATE_RADIUS)
    context.fillStyle = theme.background
    context.fill()
  }

  context.fillStyle = theme.numberFill
  for (const { x, y, radius } of drawing.numbers) {
    context.beginPath()
    context.arc(x, y, radius, 0, Math.PI * 2)
    context.fill()
  }

  context.textBaseline = 'middle'
  for (const { text, x, y, font, ink, align } of drawing.texts) {
    context.font = fontOf(font, theme)
    context.fillStyle = theme.ink[ink]
    context.textAlign = align
    context.fillText(text, x, y)
  }
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The browser returned no image'))), 'image/png')
  })
}
