import { joinAreas } from './content-area'
import type { Rect, Size } from './minimap'
import { containRect, wrapText } from './story-layout'
import type { StoryPanel } from './storyline'
import type { ViewerText } from './viewer-text'

export type FilmSpeed = 'slow' | 'normal' | 'fast'
export type FilmFont = 'number' | 'title' | 'meta' | 'code' | 'action'
export type FilmInk = 'strong' | 'muted' | 'onNumber' | NonNullable<StoryPanel['status']>
export type MeasureFilmText = (text: string, font: FilmFont) => number

export const FILM_SPEEDS = ['slow', 'normal', 'fast'] as const satisfies readonly FilmSpeed[]
const SCENE_SECONDS: Record<FilmSpeed, number> = { slow: 3.4, normal: 2.2, fast: 1.5 }
const LAST_HOLD = 0.6
const FADE = 0.3
const ZOOM_START = 0.4
const ZOOM_LENGTH = 0.5
const ACTION_LENGTH = 0.85
const ACTION_FADE = 0.2

const MARGIN = 28
const HEADER_PADDING = 18
const TITLE_LINE = 30
const TITLE_LINES = 2
const META_LINE = 22
const NUMBER_RADIUS = 16
const NUMBER_SPACE = 44
const NAME_GAP = 24
const CAPTION_SPACE = 28
const PAIR_GAP = 14
const BAR_SPACE = 74
const BAR_FROM_BOTTOM = 32
const BAR_HEIGHT = 6
const BAR_GAP = 8
const ACTION_HEIGHT = 40
const ACTION_PADDING = 20
const ACTION_BOTTOM = 18
const ACTION_ROOM = ACTION_HEIGHT + ACTION_BOTTOM + 8
const STAGE_PADDING = 12

const PORTRAIT_ASPECT = 0.8
const WIDE = { width: 1000, minStage: 480, maxStage: 640, mixedStage: 640 } as const
const TALL = { width: 620, minStage: 560, maxStage: 820 } as const
const MAX_ENLARGEMENT = 2.5
const MAX_UNITS_PER_PIXEL = 1.5
const NOTICEABLE = 1.05

export interface FilmText {
  text: string
  x: number
  y: number
  font: FilmFont
  ink: FilmInk
  align: 'left' | 'center' | 'right'
}

export interface FilmArea {
  rect: Rect
  isChosen: boolean
}

export interface FilmPicture {
  image: string | undefined
  box: Rect
  whole: Rect | null
  enlarged: Rect | null
  area: Rect | null
}

export interface FilmScene {
  number: number
  title: string
  texts: FilmText[]
  stageTexts: FilmText[]
  pictures: FilmPicture[]
  action: { text: string; plate: Rect } | null
}

export interface Film extends Size {
  scenes: FilmScene[]
  stage: Rect
  numberCircle: { x: number; y: number; radius: number }
  bars: Rect[]
  sceneSeconds: number
  seconds: number
  opensWithZoom: boolean
}

export interface FilmInput {
  heading: string
  versionLabel: string
  panels: readonly StoryPanel[]
  imageSizes: ReadonlyMap<string, Size>
  areas: ReadonlyArray<FilmArea | null>
  fallbackAspect: number
  speed: FilmSpeed
  measure: MeasureFilmText
  label: ViewerText
}

export interface FilmMoment {
  index: number
  fade: number
  zoom: number
  action: number
  progress: number
}

function ease(value: number): number {
  const x = Math.min(1, Math.max(0, value))
  return x * x * (3 - 2 * x)
}

export function filmSeconds(sceneCount: number, speed: FilmSpeed): number {
  return sceneCount === 0 ? 0 : sceneCount * SCENE_SECONDS[speed] + LAST_HOLD
}

export function momentAt(film: Pick<Film, 'scenes' | 'sceneSeconds' | 'opensWithZoom'>, seconds: number): FilmMoment {
  const index = Math.max(0, Math.min(film.scenes.length - 1, Math.floor(seconds / film.sceneSeconds + 1e-6)))
  const since = Math.max(0, seconds - index * film.sceneSeconds)
  return {
    index,
    fade: index === 0 ? 1 : ease(since / FADE),
    zoom: index === 0 && film.opensWithZoom ? ease((since - ZOOM_START) / ZOOM_LENGTH) : 1,
    action: film.scenes[index]?.action ? ease((since - film.sceneSeconds + ACTION_LENGTH) / ACTION_FADE) : 0,
    progress: Math.min(1, since / film.sceneSeconds),
  }
}

export function sceneStart(film: Film, index: number): number {
  return index * film.sceneSeconds
}

export function settledAt(film: Film, index: number): number {
  return sceneStart(film, index) + (index === 0 && film.opensWithZoom ? ZOOM_START + ZOOM_LENGTH : FADE) + 0.01
}

export function settle(film: Film, seconds: number): number {
  return film.scenes.length === 0 ? seconds : Math.max(seconds, settledAt(film, momentAt(film, seconds).index))
}

interface Shape {
  width: number
  stageHeight: number
}

export function chooseFilmShape(imageSizes: ReadonlyMap<string, Size>, fallbackAspect: number): Shape {
  const aspects = [...imageSizes.values()].map(({ width, height }) => width / height)
  if (aspects.length === 0) aspects.push(fallbackAspect)
  aspects.sort((a, b) => a - b)
  const median = aspects[Math.floor(aspects.length / 2)]!
  const tallCount = aspects.filter((aspect) => aspect < PORTRAIT_ASPECT).length
  if (tallCount > 0 && tallCount < aspects.length) return { width: WIDE.width, stageHeight: WIDE.mixedStage }
  const shape = tallCount > 0 ? TALL : WIDE
  const ideal = (shape.width - MARGIN * 2) / median
  return { width: shape.width, stageHeight: Math.round(Math.min(shape.maxStage, Math.max(shape.minStage, ideal)) / 2) * 2 }
}

export function enlarge(image: Size, whole: Rect, { rect: area, isChosen }: FilmArea, box: Rect, bottomRoom: number): Rect {
  const fitted = whole.width / image.width
  const target = {
    width: box.width - STAGE_PADDING * 2,
    height: box.height - STAGE_PADDING * 2 - bottomRoom,
  }
  const wanted = Math.min(target.width / (area.width * image.width), target.height / (area.height * image.height))
  const scale = Math.max(fitted, Math.min(wanted, isChosen ? Infinity : fitted * MAX_ENLARGEMENT, MAX_UNITS_PER_PIXEL))
  const width = image.width * scale
  const height = image.height * scale
  const place = (start: number, length: number, size: number, center: number, room: number) => {
    if (size <= length) return start + (length - size) / 2
    const ideal = start + (length - room) / 2 - center * size
    return Math.min(start, Math.max(start + length - size, ideal))
  }
  return {
    x: place(box.x, box.width, width, area.x + area.width / 2, 0),
    y: place(box.y, box.height, height, area.y + area.height / 2, bottomRoom),
    width,
    height,
  }
}

function barsOf(count: number, width: number, height: number): Rect[] {
  const gap = Math.min(BAR_GAP, (width - MARGIN * 2) / Math.max(1, count) / 3)
  const barWidth = (width - MARGIN * 2 - gap * (count - 1)) / Math.max(1, count)
  return Array.from({ length: count }, (_, index) => ({
    x: MARGIN + index * (barWidth + gap),
    y: height - BAR_FROM_BOTTOM,
    width: barWidth,
    height: BAR_HEIGHT,
  }))
}

interface Header {
  height: number
  textsOf: (panel: StoryPanel) => FilmText[]
  numberY: number
}

function layoutHeader({ heading, versionLabel, panels, measure, label }: FilmInput, width: number): Header {
  const isTall = width < WIDE.width
  const inner = width - MARGIN * 2
  const versionWidth = measure(` ${versionLabel}`, 'meta')
  const [shortHeading = ''] = wrapText(heading, inner * (isTall ? 1 : 0.4) - versionWidth, 1, (text) => measure(text, 'meta'))
  const name = `${shortHeading} ${versionLabel}`.trim()
  const nameSpace = isTall ? 0 : measure(name, 'meta') + NAME_GAP
  const linesOf = ({ title }: StoryPanel) =>
    wrapText(title, inner - NUMBER_SPACE - nameSpace, TITLE_LINES, (text) => measure(text, 'title'))
  const lineCount = Math.max(1, ...panels.map((panel) => linesOf(panel).length))
  const hasMeta = panels.some(({ code, status }) => code || status)
  const nameTop = isTall ? META_LINE + 4 : 0
  const titleTop = HEADER_PADDING + nameTop
  const numberY = titleTop + TITLE_LINE / 2

  const textsOf = (panel: StoryPanel): FilmText[] => {
    const titleLines = linesOf(panel)
    const metaY = titleTop + titleLines.length * TITLE_LINE + META_LINE / 2 - 2
    const texts: FilmText[] = [
      { text: String(panel.number), x: MARGIN + NUMBER_RADIUS, y: numberY, font: 'number', ink: 'onNumber', align: 'center' },
      isTall
        ? { text: name, x: MARGIN, y: HEADER_PADDING + META_LINE / 2 - 2, font: 'meta', ink: 'muted', align: 'left' }
        : { text: name, x: width - MARGIN, y: numberY, font: 'meta', ink: 'muted', align: 'right' },
      ...titleLines.map((text, line): FilmText => ({
        text,
        x: MARGIN + NUMBER_SPACE,
        y: titleTop + TITLE_LINE * (line + 0.5),
        font: 'title',
        ink: 'strong',
        align: 'left',
      })),
    ]
    const metaX = MARGIN + NUMBER_SPACE
    if (panel.code) texts.push({ text: panel.code, x: metaX, y: metaY, font: 'code', ink: 'muted', align: 'left' })
    if (panel.status) {
      const x = panel.code ? metaX + measure(panel.code, 'code') + 10 : metaX
      texts.push({ text: label(panel.status), x, y: metaY, font: 'code', ink: panel.status, align: 'left' })
    }
    return texts
  }
  return { height: titleTop + lineCount * TITLE_LINE + (hasMeta ? META_LINE : 0) + HEADER_PADDING, textsOf, numberY }
}

function layoutPictures(
  { frames, next }: StoryPanel,
  { imageSizes, measure, label }: FilmInput,
  area: FilmArea | null,
  stage: Rect,
): { pictures: FilmPicture[]; texts: FilmText[] } {
  const texts: FilmText[] = []
  const captionSpace = frames.some(({ caption }) => caption) ? CAPTION_SPACE : 0
  const width = (stage.width - PAIR_GAP * (frames.length - 1)) / frames.length
  const pictures = frames.map(({ image, caption, emptyText }, index): FilmPicture => {
    const box = { x: stage.x + index * (width + PAIR_GAP), y: stage.y + captionSpace, width, height: stage.height - captionSpace }
    if (caption) texts.push({ text: caption, x: box.x + 2, y: stage.y + captionSpace / 2 - 2, font: 'code', ink: 'muted', align: 'left' })
    const size = image ? imageSizes.get(image) : undefined
    if (!size) {
      const lines = wrapText(image ? label('imageFailed') : emptyText, width - 48, 3, (text) => measure(text, 'meta'))
      texts.push(
        ...lines.map((text, line): FilmText => ({
          text,
          x: box.x + width / 2,
          y: box.y + box.height / 2 + (line - (lines.length - 1) / 2) * META_LINE,
          font: 'meta',
          ink: 'muted',
          align: 'center',
        })),
      )
      return { image, box, whole: null, enlarged: null, area: null }
    }
    const whole = containRect(size, box)
    const enlarged = area && enlarge(size, whole, area, box, next?.label ? ACTION_ROOM : 0)
    return { image, box, whole, area: area?.rect ?? null, enlarged: enlarged && enlarged.width > whole.width * NOTICEABLE ? enlarged : null }
  })
  return { pictures, texts }
}

function layoutAction({ next }: StoryPanel, stage: Rect, measure: MeasureFilmText): FilmScene['action'] {
  if (!next?.label) return null
  const [name = ''] = wrapText(next.label, stage.width * 0.8, 1, (text) => measure(text, 'action'))
  const text = `${name}  →`
  const width = measure(text, 'action') + ACTION_PADDING * 2
  return {
    text,
    plate: {
      x: stage.x + (stage.width - width) / 2,
      y: stage.y + stage.height - ACTION_BOTTOM - ACTION_HEIGHT,
      width,
      height: ACTION_HEIGHT,
    },
  }
}

export function planFilm(input: FilmInput): Film {
  const { panels, areas, speed, measure } = input
  const { width, stageHeight } = chooseFilmShape(input.imageSizes, input.fallbackAspect)
  const header = layoutHeader(input, width)
  const stage = { x: MARGIN, y: header.height, width: width - MARGIN * 2, height: stageHeight }
  const height = Math.ceil((header.height + stageHeight + BAR_SPACE) / 2) * 2
  const scenes = panels.map((panel, index): FilmScene => {
    const { pictures, texts } = layoutPictures(panel, input, areas[index] ?? null, stage)
    return {
      number: panel.number,
      title: panel.title,
      texts: header.textsOf(panel),
      stageTexts: texts,
      pictures,
      action: layoutAction(panel, stage, measure),
    }
  })
  return {
    width,
    height,
    scenes,
    stage,
    numberCircle: { x: MARGIN + NUMBER_RADIUS, y: header.numberY, radius: NUMBER_RADIUS },
    bars: barsOf(panels.length, width, height),
    sceneSeconds: SCENE_SECONDS[speed],
    seconds: filmSeconds(panels.length, speed),
    opensWithZoom: scenes[0]?.pictures.some(({ enlarged }) => enlarged) ?? false,
  }
}

export function sceneKey({ frames }: StoryPanel, index: number): string {
  return `${index}:${frames.map(({ image }) => image ?? '').join('|')}`
}

export function chooseAreas(
  panels: readonly StoryPanel[],
  { found, chosen }: { found: ReadonlyMap<string, Rect | null>; chosen: ReadonlyMap<string, Rect> },
): Array<FilmArea | null> {
  return panels.map((panel, index) => {
    const picked = chosen.get(sceneKey(panel, index))
    if (picked) return { rect: picked, isChosen: true }
    const rect = joinAreas(panel.frames.map(({ image }) => (image ? (found.get(image) ?? null) : null)))
    return rect && { rect, isChosen: false }
  })
}
