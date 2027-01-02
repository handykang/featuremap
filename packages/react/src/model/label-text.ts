import type { EdgeChange, Edge } from '@featuremap/schema/browser'
import type { Size } from './minimap'

export interface NamedLine {
  edge: Edge
  diffType?: EdgeChange['type']
}

interface LabelWord {
  text: string
  gap: string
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
const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/
const HIRAGANA_ONLY = /^[\u3040-\u309f]+$/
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
  let width = 0
  for (const char of text) width += char >= FIRST_WIDE_CHAR ? ROOMY_WIDE_WIDTH : ROOMY_LATIN_WIDTH
  return width
}

const knownCharWidths = new Map<string, number>()

function charWidth(char: string): number {
  const known = knownCharWidths.get(char)
  if (known !== undefined) return known
  const width = CHAR_WIDTHS.find(([kind]) => kind.test(char))?.[1] ?? PLAIN_CHAR_WIDTH
  knownCharWidths.set(char, width)
  return width
}

export function textWidth(text: string): number {
  let width = 0
  for (const char of text) width += charWidth(char)
  return width
}

function splitJapanese(word: string): string[] {
  if (!JAPANESE.test(word)) return [word]
  return [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(word)].reduce<string[]>((parts, { segment, isWordLike }) => {
    const last = parts.at(-1)
    const isEnding = !isWordLike || HIRAGANA_ONLY.test(segment)
    return last !== undefined && isEnding ? [...parts.slice(0, -1), last + segment] : [...parts, segment]
  }, [])
}

function wordsOf(text: string): LabelWord[] {
  return text
    .split(' ')
    .filter(Boolean)
    .flatMap((word) => splitJapanese(word).map((part, index) => ({ text: part, gap: index === 0 ? ' ' : '' })))
}

const joinWords = (words: readonly LabelWord[]) => words.map(({ text, gap }, index) => (index === 0 ? text : gap + text)).join('')

export function breakLabel(text: string, maxLines: number): string[] {
  const words = wordsOf(text)
  if (words.length < 2) return text ? [text] : []
  const packInto = (width: number) =>
    words.reduce<string[]>((lines, word) => {
      const last = lines.at(-1)
      const joined = last === undefined ? word.text : last + word.gap + word.text
      if (last !== undefined && roomyTextWidth(joined) <= width) return [...lines.slice(0, -1), joined]
      return [...lines, word.text]
    }, [])
  const widths = words.flatMap((_, start) =>
    words.slice(start).map((__, length) => roomyTextWidth(joinWords(words.slice(start, start + length + 1)))),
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
  const wordCount = wordsOf(edge.edge.label ?? '').length
  return measureRoomyLabel(lines).width <= widest || maxLines >= wordCount ? lines : fitLabel(edge, widest, maxLines + 1)
}

export function breakDownwardLabel(edge: NamedLine, widest: number): readonly string[] {
  const oneLine = linesOfLabel(edge, 1)
  if (measureRoomyLabel(oneLine).width <= Math.min(widest, ONE_LINE_BELOW)) return oneLine
  return fitLabel(edge, widest, LABEL_LINES)
}
