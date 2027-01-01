import type { Rect, Size } from '../model/minimap'
import { listScalesToTry, sharpestUsefulScale } from '../model/flow-image'
import type { Brush } from './dom-image/brush'
import { paintDom } from './dom-image/paint-dom'
import { canvasToPng, loadReadableImage, sizeOfImage, type ImageCache } from './story-image'

export class FlowTooLargeError extends Error {
  constructor({ width, height }: Size) {
    super(`The browser has no canvas for a flow of ${Math.round(width)} by ${Math.round(height)}`)
    this.name = 'FlowTooLargeError'
  }
}

export interface FlowImage {
  png: Blob
  unreadableCount: number
}

interface Sheet {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  scale: number
}

function openSheet({ width, height }: Size, scale: number, background: string): Sheet | null {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
    const [, , , alpha] = context.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data
    return alpha === 255 ? { canvas, context, scale } : null
  } catch {
    return null
  }
}

const release = (canvas: HTMLCanvasElement) => {
  canvas.width = 0
  canvas.height = 0
}

async function loadPictures(root: Element) {
  const cache: ImageCache = new Map()
  const shown = [...root.querySelectorAll('img')]
  const pictures = new Map<HTMLImageElement, HTMLImageElement>()
  await Promise.all(
    shown.map(async (element) => {
      const loading = cache.get(element.src) ?? loadReadableImage(element.src)
      cache.set(element.src, loading)
      const picture = await loading
      if (picture) pictures.set(element, picture)
    }),
  )
  return { pictures, unreadableCount: new Set(shown.filter((element) => !pictures.has(element)).map(({ src }) => src)).size }
}

const sizeOfBox = ({ clientWidth, clientHeight }: Element): Size => ({ width: Math.max(1, clientWidth), height: Math.max(1, clientHeight) })

export async function drawFlowImage(root: HTMLElement, area: Rect): Promise<FlowImage> {
  const [{ pictures, unreadableCount }] = await Promise.all([loadPictures(root), document.fonts?.ready])
  const wanted = sharpestUsefulScale([...pictures].map(([element, picture]) => ({ original: sizeOfImage(picture), drawn: sizeOfBox(element) })))
  const background = getComputedStyle(root).getPropertyValue('--fm-canvas-bg').trim() || '#ffffff'
  const { left, top } = root.getBoundingClientRect()

  for (const scale of listScalesToTry(area, wanted)) {
    const sheet = openSheet(area, scale, background)
    if (!sheet) continue
    const { canvas, context } = sheet
    context.setTransform(scale, 0, 0, scale, -area.x * scale, -area.y * scale)
    context.imageSmoothingQuality = 'high'
    const brush: Brush = { context, scale, origin: { x: left, y: top }, pictures }
    paintDom(brush, root)
    const png = await canvasToPng(canvas).catch(() => null)
    release(canvas)
    if (png) return { png, unreadableCount }
  }
  throw new FlowTooLargeError(area)
}
