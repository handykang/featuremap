import { useEffect, useState, type RefObject } from 'react'
import { findContentArea } from '../../model/content-area'
import type { Rect } from '../../model/minimap'
import { chooseAreas, planFilm, type FilmInput } from '../../model/story-film'
import { breathe } from '../film/breathe'
import { createFilmMeasure, loadFilmFonts, type FilmLook } from '../film/painter'
import { loadPanelImages, readStoryTheme, sizeOfImage, type ImageCache } from '../story-image'

export type ChosenAreas = ReadonlyMap<string, Rect>

export interface StoryFilmInput extends Omit<FilmInput, 'imageSizes' | 'measure' | 'areas'> {
  mode: 'light' | 'dark'
  isEnlarging: boolean
  chosenAreas: ChosenAreas
  resolveImageUrl?: (path: string) => string
}

export type StoryFilmState =
  | { status: 'loading' }
  | { status: 'ready'; look: FilmLook; unreadableCount: number }
  | { status: 'failed' }

const INSPECTED_LENGTH = 720

function inspectImage(image: HTMLImageElement): Rect | null {
  const size = sizeOfImage(image)
  const scale = Math.min(1, INSPECTED_LENGTH / Math.max(size.width, size.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(size.width * scale))
  canvas.height = Math.max(1, Math.round(size.height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.imageSmoothingQuality = 'high'
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return findContentArea(context.getImageData(0, 0, canvas.width, canvas.height))
}

type FoundAreas = Map<HTMLImageElement, Rect | null>

async function findAreas(images: ReadonlyMap<string, HTMLImageElement>, known: FoundAreas, signal: AbortSignal) {
  const areas = new Map<string, Rect | null>()
  for (const [path, image] of images) {
    if (!known.has(image)) {
      await breathe(signal)
      known.set(image, inspectImage(image))
    }
    areas.set(path, known.get(image) ?? null)
  }
  return areas
}

export function useStoryFilm(input: StoryFilmInput, themeSource: RefObject<HTMLElement | null>): { state: StoryFilmState; isCurrent: boolean } {
  const [imageCache] = useState<ImageCache>(() => new Map())
  const [foundAreas] = useState<FoundAreas>(() => new Map())
  const [prepared, setPrepared] = useState<{ input: StoryFilmInput | null; state: StoryFilmState }>({ input: null, state: { status: 'loading' } })

  useEffect(() => {
    const stop = new AbortController()
    const prepare = async (): Promise<StoryFilmState> => {
      const { panels, isEnlarging, chosenAreas, mode } = input
      const { images, unreadableCount } = await loadPanelImages(panels, input.resolveImageUrl, imageCache)
      const found = isEnlarging ? await findAreas(images, foundAreas, stop.signal) : null
      const context = document.createElement('canvas').getContext('2d')
      if (!context || !themeSource.current) return { status: 'failed' }
      const theme = readStoryTheme(themeSource.current, mode)
      await loadFilmFonts(theme, panels.map(({ title, next }) => `${title} ${next?.label ?? ''}`).join(' '))
      const film = planFilm({
        ...input,
        imageSizes: new Map([...images].map(([path, image]) => [path, sizeOfImage(image)])),
        areas: found ? chooseAreas(panels, { found, chosen: chosenAreas }) : [],
        measure: createFilmMeasure(context, theme),
      })
      return { status: 'ready', look: { film, images, theme }, unreadableCount }
    }
    prepare()
      .catch((): StoryFilmState => ({ status: 'failed' }))
      .then((next) => {
        if (!stop.signal.aborted) setPrepared({ input, state: next })
      })
    return () => stop.abort()
  }, [input, themeSource, imageCache, foundAreas])

  return { state: prepared.state, isCurrent: prepared.input === input }
}
