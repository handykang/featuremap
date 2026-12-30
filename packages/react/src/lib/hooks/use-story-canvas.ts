import { useEffect, useRef, useState, type RefObject } from 'react'
import { layoutStory, type StoryLayoutInput } from '../../model/story-layout'
import {
  createMeasure,
  drawStory,
  loadPanelImages,
  loadStoryFonts,
  readStoryTheme,
  sizeOfImage,
  type ImageCache,
} from '../story-image'

export interface StoryCanvasInput extends Omit<StoryLayoutInput, 'imageSizes' | 'measure'> {
  mode: 'light' | 'dark'
  resolveImageUrl?: (path: string) => string
}

export type StoryCanvasState =
  | { status: 'drawing' }
  | { status: 'ready'; width: number; unreadableCount: number }
  | { status: 'failed' }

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
      const { images, unreadableCount } = await loadPanelImages(input.panels, input.resolveImageUrl, imageCache)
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
