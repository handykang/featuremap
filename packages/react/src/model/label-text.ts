import type { EdgeChange, Edge } from '@featuremap/schema/browser'
import type { Size } from './minimap'

export interface NamedLine {
  edge: Edge
  diffType?: EdgeChange['type']
}

export const LABEL_LINES = 2
export const TIGHT_LABEL_LINES = 3
export const LABEL_LINE_HEIGHT = 13
const LABEL_FRAME_X = 10
const LABEL_FRAME_Y = 3
const ROOMY_LINE_HEIGHT = 16
const ROOMY_FRAME_X = 18
const ROOMY_FRAME_Y = 8
const ONE_LINE_BELOW = 200
const ROOMY_LATIN_WIDTH = 7.4
const ROOMY_WIDE_WIDTH = 12
const FIRST_WIDE_CHAR = '\u1100'
const CHAR_WIDTHS: ReadonlyArray<readonly [RegExp, number]> = [
  [/[\u1100-\uffff]/, 11.1],
  [/[ .,:;·'|ijlI]/, 3.5],
  [/[-()/frt]/, 4.8],
  [/[mwMW]/, 11],
  [/[A-Z+]/, 8.6],
]
const PLAIN_CHAR_WIDTH = 7

function roomyTextWidth(text: string): number {
  return [...text].reduce((sum, char) => sum + (char >= FIRST_WIDE_CHAR ? ROOMY_WIDE_WIDTH : ROOMY_LATIN_WIDTH), 0)
}

export function textWidth(text: string): number {
  return [...text].reduce((sum, char) => sum + (CHAR_WIDTHS.find(([kind]) => kind.test(char))?.[1] ?? PLAIN_CHAR_WIDTH), 0)
}

export function breakLabel(text: string, maxLines: number): string[] {
  const words = text.split(' ').filter(Boolean)
  if (words.length < 2) return text ? [text] : []
  const packInto = (width: number) =>
    words.reduce<string[]>((lines, word) => {
      const last = lines.at(-1)
      const joined = last === undefined ? word : `${last} ${word}`
      if (last !== undefined && roomyTextWidth(joined) <= width) return [...lines.slice(0, -1), joined]
      return [...lines, word]
    }, [])
  const widths = words.flatMap((_, start) =>
    words.slice(start).map((__, length) => roomyTextWidth(words.slice(start, start + length + 1).join(' '))),
  )
  for (const width of widths.sort((a, b) => a - b)) {
    const lines = packInto(width)
    if (lines.length <= maxLines && lines.every((line) => roomyTextWidth(line) <= width)) return lines
  }
  return [text]
}

export function linesOfLabel({ edge, diffType }: NamedLine, maxLines: number): readonly string[] {
  const lines = breakLabel(edge.label ?? '', maxLines)
  return diffType === 'added' ? lines.map((line, index) => (index === 0 ? `+ ${line}` : line)) : lines
}

export function measureRoomyLabel(lines: readonly string[]): Size {
  if (lines.length === 0) return { width: 0, height: 0 }
  return {
    width: Math.ceil(Math.max(...lines.map(roomyTextWidth))) + ROOMY_FRAME_X,
    height: lines.length * ROOMY_LINE_HEIGHT + ROOMY_FRAME_Y,
  }
}

export function measureLabel(lines: readonly string[]): Size {
  if (lines.length === 0) return { width: 0, height: 0 }
  return {
    width: Math.ceil(Math.max(...lines.map(textWidth))) + LABEL_FRAME_X,
    height: lines.length * LABEL_LINE_HEIGHT + LABEL_FRAME_Y,
  }
}

export function fitLabel(edge: NamedLine, widest: number, maxLines: number): readonly string[] {
  const lines = linesOfLabel(edge, maxLines)
  const wordCount = (edge.edge.label ?? '').split(' ').length
  return measureRoomyLabel(lines).width <= widest || maxLines >= wordCount ? lines : fitLabel(edge, widest, maxLines + 1)
}

export function breakDownwardLabel(edge: NamedLine, widest: number): readonly string[] {
  const oneLine = linesOfLabel(edge, 1)
  if (measureRoomyLabel(oneLine).width <= Math.min(widest, ONE_LINE_BELOW)) return oneLine
  return fitLabel(edge, widest, LABEL_LINES)
}
