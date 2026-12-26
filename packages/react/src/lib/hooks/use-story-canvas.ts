import { useEffect, useRef, useState, type RefObject } from 'react'
import { layoutStory, type StoryLayoutInput } from '../../model/story-layout'
import {
  createMeasure,
  drawStory,
  loadReadableImage,
  loadStoryFonts,
  readStoryTheme,
  sizeOfImage,
  type LoadedImages,
} from '../story-image'

export interface StoryCanvasInput extends Omit<StoryLayoutInput, 'imageSizes' | 'measure'> {
  mode: 'light' | 'dark'
  resolveImageUrl?: (path: string) => string
}

export type StoryCanvasState =
  | { status: 'drawing' }
  | { status: 'ready'; width: number; unreadableCount: number }
  | { status: 'failed' }

type ImageCache = Map<string, Promise<HTMLImageElement | null>>

async function loadPanelImages(
  { panels, resolveImageUrl }: StoryCanvasInput,
  cache: ImageCache,
): Promise<{ images: LoadedImages; unreadableCount: number }> {
  const paths = [...new Set(panels.flatMap(({ frames }) => frames.flatMap(({ image }) => image ?? [])))]
  const images = new Map<string, HTMLImageElement>()
  await Promise.all(
    paths.map(async (path) => {
      if (!resolveImageUrl) return
      const url = resolveImageUrl(path)
      const loading = cache.get(url) ?? loadReadableImage(url)
      cache.set(url, loading)
      const image = await loading
      if (image) images.set(path, image)
    }),
  )
  return { images, unreadableCount: paths.length - images.size }
}

export function useStoryCanvas(input: StoryCanvasInput): {
  canvasRef: RefObject<HTMLCanvasElement | null>
  state: StoryCanvasState
} {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [imageCache] = useState<ImageCache>(() => new Map())
  const [state, setState] = useState<StoryCanvasState>({ status: 'drawing' })

  useEffect(() => {
    let isStale = false
    const draw = async () => {
      const { images, unreadableCount } = await loadPanelImages(input, imageCache)
      const canvas = canvasRef.current
      const context = canvas?.getContext('2d')
      if (isStale) return
      if (!canvas || !context) {
        setState({ status: 'failed' })
        return
      }
      const theme = readStoryTheme(canvas, input.mode)
      await loadStoryFonts(theme, input.panels.map(({ title }) => title).join(' '))
      if (isStale) return
      const drawing = layoutStory({
        ...input,
        imageSizes: new Map([...images].map(([path, image]) => [path, sizeOfImage(image)])),
        measure: createMeasure(context, theme),
      })
      drawStory(canvas, context, drawing, images, theme)
      setState({ status: 'ready', width: drawing.width, unreadableCount })
    }
    setState({ status: 'drawing' })
    draw().catch(() => {
      if (!isStale) setState({ status: 'failed' })
    })
    return () => {
      isStale = true
    }
  }, [input, imageCache])

  return { canvasRef, state }
}
