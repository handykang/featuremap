import type { CardChange } from '@featuremap/schema/browser'
import type { Rect, Size } from './minimap'
import type { StoryLink, StoryPanel } from './storyline'
import { VIEWER_TEXT, type ViewerText } from './viewer-text'

export type StoryFont = 'heading' | 'title' | 'meta' | 'label' | 'number'
export type StoryInk = 'strong' | 'muted' | 'onNumber' | CardChange['type']
export type MeasureText = (text: string, font: StoryFont) => number

export interface StoryText {
  text: string
  x: number
  y: number
  font: StoryFont
  ink: StoryInk
  align: 'left' | 'center'
}

export interface StoryFrameBox extends Rect {
  image: string | undefined
  imageRect: Rect | null
}

export interface StoryConnector {
  points: Array<{ x: number; y: number }>
  isConnected: boolean
}

export interface StoryDrawing extends Size {
  texts: StoryText[]
  numbers: Array<{ x: number; y: number; radius: number }>
  frames: StoryFrameBox[]
  connectors: StoryConnector[]
  labelPlates: Rect[]
}

export interface StoryLayoutInput {
  heading: string
  versionLabel: string
  panels: readonly StoryPanel[]
  imageSizes: ReadonlyMap<string, Size>
  fallbackAspect: number
  measure: MeasureText
  label?: ViewerText
}

export const LINE_HEIGHT: Record<StoryFont, number> = { heading: 24, title: 19, meta: 16, label: 14, number: 14 }

const MARGIN = 32
const CONTENT_WIDTH = 944
const PANEL_GAP = 76
const PAIR_GAP = 12
const ROW_GAP = 60
const HEADING_GAP = 22
const NUMBER_RADIUS = 11
const NUMBER_SPACE = 30
const TITLE_LINES = 2
const LABEL_LINES = 4
const LABEL_WIDTH = PANEL_GAP - 8
const ARROW_INSET = 9
const TURN_INSET = 15
const HEADER_GAP = 8
const PLATE_PADDING = 8
const PLATE_HEIGHT = 20
const LABEL_LIFT = 9
const MIN_ASPECT = 0.46
const MAX_ASPECT = 1.78
const WIDE_ASPECT = 1.2
const SQUARE_ASPECT = 0.75

function median(values: readonly number[]): number | undefined {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

export function chooseFrameAspect(imageSizes: ReadonlyMap<string, Size>, fallback: number): number {
  const aspects = [...imageSizes.values()].map(({ width, height }) => width / height)
  return Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, median(aspects) ?? fallback))
}

interface FrameScale {
  perRow: number
  maxWidth: number
}

export function chooseFrameScale(aspect: number, frameCount: number): FrameScale {
  if (aspect >= WIDE_ASPECT) return { perRow: frameCount === 4 ? 2 : 3, maxWidth: 560 }
  if (aspect >= SQUARE_ASPECT) return { perRow: 3, maxWidth: 320 }
  return { perRow: 4, maxWidth: 220 }
}

export function wrapText(text: string, maxWidth: number, maxLines: number, measure: (text: string) => number): string[] {
  const words = text.trim().split(/\s+/).flatMap((word) => breakWord(word, maxWidth, measure))
  const lines: string[] = []
  for (const { text: word, isContinuation } of words) {
    const last = lines.at(-1)
    const joined = last === undefined ? word : `${last}${isContinuation ? '' : ' '}${word}`
    if (last !== undefined && measure(joined) <= maxWidth) lines[lines.length - 1] = joined
    else lines.push(word)
  }
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  let ending = kept[maxLines - 1] ?? ''
  while (ending.length > 0 && measure(`${ending}…`) > maxWidth) ending = [...ending].slice(0, -1).join('')
  return [...kept.slice(0, -1), `${ending.trimEnd()}…`]
}

function breakWord(word: string, maxWidth: number, measure: (text: string) => number) {
  const parts: Array<{ text: string; isContinuation: boolean }> = []
  let current = ''
  for (const char of word) {
    if (current && measure(current + char) > maxWidth) {
      parts.push({ text: current, isContinuation: parts.length > 0 })
      current = ''
    }
    current += char
  }
  if (current) parts.push({ text: current, isContinuation: parts.length > 0 })
  return parts
}

export function containRect(image: Size, box: Rect): Rect {
  const scale = Math.min(box.width / image.width, box.height / image.height)
  const width = image.width * scale
  const height = image.height * scale
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

function splitRows(panels: readonly StoryPanel[], perRow: number): StoryPanel[][] {
  const rows: StoryPanel[][] = []
  let used = Infinity
  for (const panel of panels) {
    if (used + panel.frames.length > perRow) {
      rows.push([])
      used = 0
    }
    rows.at(-1)?.push(panel)
    used += panel.frames.length
  }
  return rows
}

interface PlacedPanel {
  panel: StoryPanel
  rowIndex: number
  titleLines: string[]
  x: number
  top: number
  metaY: number
  captionY: number
  right: number
  frameTop: number
  frameBottom: number
  middleY: number
}

interface FrameSize extends Size {
  perRow: number
}

function chooseFrameSize({ panels, imageSizes, fallbackAspect }: StoryLayoutInput): FrameSize {
  const aspect = chooseFrameAspect(imageSizes, fallbackAspect)
  const frameCount = Math.max(1, panels.reduce((sum, panel) => sum + panel.frames.length, 0))
  const { perRow, maxWidth } = chooseFrameScale(aspect, frameCount)
  const columnCount = Math.min(perRow, frameCount)
  const width = Math.min(maxWidth, Math.floor((CONTENT_WIDTH - (columnCount - 1) * PANEL_GAP) / columnCount))
  return { perRow, width, height: Math.round(width / aspect) }
}

function placePanels({ panels, measure }: StoryLayoutInput, frame: FrameSize): PlacedPanel[] {
  let top = MARGIN + LINE_HEIGHT.heading + HEADING_GAP
  return splitRows(panels, frame.perRow).flatMap((row, rowIndex) => {
    const widths = row.map(({ frames }) => frames.length * frame.width + (frames.length - 1) * PAIR_GAP)
    const titles = row.map(({ title }, index) =>
      wrapText(title, (widths[index] ?? 0) - NUMBER_SPACE, TITLE_LINES, (text) => measure(text, 'title')),
    )
    const titleBottom = top + Math.max(...titles.map((lines) => lines.length)) * LINE_HEIGHT.title
    const hasMeta = row.some(({ code, status }) => code || status)
    const hasCaption = row.some(({ frames }) => frames.some(({ caption }) => caption))
    const captionTop = titleBottom + (hasMeta ? LINE_HEIGHT.meta + 2 : 0) + HEADER_GAP
    const frameTop = captionTop + (hasCaption ? LINE_HEIGHT.meta + 4 : 0)

    let x = MARGIN
    const placed = row.map((panel, index): PlacedPanel => {
      const left = x
      const right = left + (widths[index] ?? 0)
      x = right + PANEL_GAP
      return {
        panel,
        rowIndex,
        titleLines: titles[index] ?? [],
        x: left,
        top,
        metaY: titleBottom + LINE_HEIGHT.meta / 2 + 1,
        captionY: captionTop + LINE_HEIGHT.meta / 2,
        right,
        frameTop,
        frameBottom: frameTop + frame.height,
        middleY: frameTop + frame.height / 2,
      }
    })
    top = frameTop + frame.height + ROW_GAP
    return placed
  })
}

function headerTexts({ panel, titleLines, x, top, metaY }: PlacedPanel, measure: MeasureText, label: ViewerText): StoryText[] {
  const textX = x + NUMBER_SPACE
  const texts: StoryText[] = [
    {
      text: String(panel.number),
      x: x + NUMBER_RADIUS,
      y: top + LINE_HEIGHT.title / 2,
      font: 'number',
      ink: 'onNumber',
      align: 'center',
    },
    ...titleLines.map((text, line): StoryText => ({
      text,
      x: textX,
      y: top + LINE_HEIGHT.title * (line + 0.5),
      font: 'title',
      ink: 'strong',
      align: 'left',
    })),
  ]
  if (panel.code) texts.push({ text: panel.code, x: textX, y: metaY, font: 'meta', ink: 'muted', align: 'left' })
  if (panel.status) {
    const statusX = panel.code ? textX + measure(panel.code, 'meta') + 8 : textX
    const text = label(panel.status)
    texts.push({ text, x: statusX, y: metaY, font: 'meta', ink: panel.status, align: 'left' })
  }
  return texts
}

function drawFrames(
  { panel, x, captionY, frameTop, middleY }: PlacedPanel,
  { imageSizes, measure, label = VIEWER_TEXT.en }: StoryLayoutInput,
  frame: FrameSize,
): { frames: StoryFrameBox[]; texts: StoryText[] } {
  const texts: StoryText[] = []
  const frames = panel.frames.map(({ image, caption, emptyText }, index): StoryFrameBox => {
    const box: Rect = { x: x + index * (frame.width + PAIR_GAP), y: frameTop, width: frame.width, height: frame.height }
    const size = image ? imageSizes.get(image) : undefined
    if (caption) texts.push({ text: caption, x: box.x, y: captionY, font: 'meta', ink: 'muted', align: 'left' })
    if (!size) {
      const lines = wrapText(image ? label('imageUnavailable') : emptyText, frame.width - 24, 2, (text) =>
        measure(text, 'meta'),
      )
      texts.push(
        ...lines.map((text, line): StoryText => ({
          text,
          x: box.x + frame.width / 2,
          y: middleY + (line - (lines.length - 1) / 2) * LINE_HEIGHT.meta,
          font: 'meta',
          ink: 'muted',
          align: 'center',
        })),
      )
    }
    return { ...box, image, imageRect: size ? containRect(size, box) : null }
  })
  return { frames, texts }
}

interface DrawnLink {
  connector: StoryConnector
  texts: StoryText[]
  plate: Rect | null
}

function linkAcross(from: PlacedPanel, to: PlacedPanel, link: StoryLink, measure: MeasureText): DrawnLink {
  const lines = wrapText(link.label ?? '', LABEL_WIDTH, LABEL_LINES, (text) => measure(text, 'label'))
  return {
    connector: {
      points: [
        { x: from.right + ARROW_INSET, y: from.middleY },
        { x: to.x - ARROW_INSET, y: from.middleY },
      ],
      isConnected: link.isConnected,
    },
    texts: lines.map((text, line) => ({
      text,
      x: (from.right + to.x) / 2,
      y: from.middleY - LABEL_LIFT - LINE_HEIGHT.label * (lines.length - line - 0.5),
      font: 'label',
      ink: 'muted',
      align: 'center',
    })),
    plate: null,
  }
}

function linkToNextRow(from: PlacedPanel, to: PlacedPanel, link: StoryLink, measure: MeasureText): DrawnLink {
  const turnY = from.frameBottom + ROW_GAP / 2
  const rightX = from.right + TURN_INSET + ARROW_INSET
  const leftX = to.x - TURN_INSET
  const centerX = (leftX + rightX) / 2
  const [label] = wrapText(link.label ?? '', from.right - to.x - PLATE_PADDING * 2, 1, (text) => measure(text, 'label'))
  const plateWidth = label ? measure(label, 'label') + PLATE_PADDING * 2 : 0
  return {
    connector: {
      points: [
        { x: from.right + ARROW_INSET, y: from.middleY },
        { x: rightX, y: from.middleY },
        { x: rightX, y: turnY },
        { x: leftX, y: turnY },
        { x: leftX, y: to.middleY },
        { x: to.x - 4, y: to.middleY },
      ],
      isConnected: link.isConnected,
    },
    texts: label ? [{ text: label, x: centerX, y: turnY, font: 'label', ink: 'muted', align: 'center' }] : [],
    plate: label
      ? { x: centerX - plateWidth / 2, y: turnY - PLATE_HEIGHT / 2, width: plateWidth, height: PLATE_HEIGHT }
      : null,
  }
}

export function layoutStory(input: StoryLayoutInput): StoryDrawing {
  const { heading, versionLabel, measure } = input
  const frame = chooseFrameSize(input)
  const placed = placePanels(input, frame)
  const drawnFrames = placed.map((panel) => drawFrames(panel, input, frame))
  const links = placed.flatMap((from, index): DrawnLink[] => {
    const to = placed[index + 1]
    const link = from.panel.next
    if (!to || !link) return []
    return [(from.rowIndex === to.rowIndex ? linkAcross : linkToNextRow)(from, to, link, measure)]
  })

  const headingY = MARGIN + LINE_HEIGHT.heading / 2
  const versionX = MARGIN + measure(heading, 'heading') + 10
  const right = Math.max(
    versionX + measure(versionLabel, 'meta'),
    ...placed.map((panel) => panel.right),
    ...links.flatMap(({ connector }) => connector.points.map(({ x }) => x)),
  )
  const bottom = Math.max(MARGIN + LINE_HEIGHT.heading, ...placed.map(({ frameBottom }) => frameBottom))

  return {
    width: Math.ceil(right + MARGIN),
    height: Math.ceil(bottom + MARGIN),
    texts: [
      { text: heading, x: MARGIN, y: headingY, font: 'heading', ink: 'strong', align: 'left' },
      { text: versionLabel, x: versionX, y: headingY + 1, font: 'meta', ink: 'muted', align: 'left' },
      ...placed.flatMap((panel) => headerTexts(panel, measure, input.label ?? VIEWER_TEXT.en)),
      ...drawnFrames.flatMap(({ texts }) => texts),
      ...links.flatMap(({ texts }) => texts),
    ],
    numbers: placed.map(({ x, top }) => ({
      x: x + NUMBER_RADIUS,
      y: top + LINE_HEIGHT.title / 2,
      radius: NUMBER_RADIUS,
    })),
    frames: drawnFrames.flatMap(({ frames }) => frames),
    connectors: links.map(({ connector }) => connector),
    labelPlates: links.flatMap(({ plate }) => (plate ? [plate] : [])),
  }
}
