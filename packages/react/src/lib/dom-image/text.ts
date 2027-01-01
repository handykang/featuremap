import { rectOn, type Brush } from './brush'
import type { Rect } from '../../model/minimap'

export interface Letter extends Rect {
  text: string
}

export interface ShownText<T extends Letter> {
  letters: T[]
  ellipsis: { x: number; line: T } | null
}

interface PlacedLetter extends Letter {
  parent: Element
}

const ELLIPSIS = '…'
const SLACK = 0.5

const middleOf = ({ y, height }: Rect) => y + height / 2
const rightOf = ({ x, width }: Rect) => x + width
const isOnSameLine = (a: Rect, b: Rect) => Math.abs(middleOf(a) - middleOf(b)) < Math.min(a.height, b.height) / 2

export function cutToFit<T extends Letter>(letters: readonly T[], box: Rect, ellipsisWidth: number): ShownText<T> {
  const onShownLines = letters.filter((letter) => middleOf(letter) < box.y + box.height)
  const last = onShownLines.at(-1)
  const isCut = onShownLines.length < letters.length || onShownLines.some((letter) => rightOf(letter) > rightOf(box) + SLACK)
  if (!last || !isCut) return { letters: onShownLines, ellipsis: null }
  const room = rightOf(box) - ellipsisWidth + SLACK
  const kept = onShownLines.filter((letter) => !isOnSameLine(letter, last) || rightOf(letter) <= room)
  while (kept.at(-1)?.text.trim() === '') kept.pop()
  const end = kept.at(-1)
  return { letters: kept, ellipsis: { x: end && isOnSameLine(end, last) ? rightOf(end) : box.x, line: last } }
}

export function joinLines<T extends Letter>(letters: readonly T[], isSameRun: (a: T, b: T) => boolean): T[][] {
  const runs: T[][] = []
  for (const letter of letters) {
    const run = runs.at(-1)
    const before = run?.at(-1)
    if (run && before && isOnSameLine(before, letter) && isSameRun(before, letter)) run.push(letter)
    else runs.push([letter])
  }
  return runs
}

function splitLetters(text: string): string[] {
  if (typeof Intl.Segmenter === 'undefined') return [...text]
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(({ segment }) => segment)
}

function readLetters(brush: Brush, node: Text): PlacedLetter[] {
  const range = document.createRange()
  let at = 0
  return splitLetters(node.data).flatMap((text) => {
    range.setStart(node, at)
    at += text.length
    range.setEnd(node, at)
    const [widest] = [...range.getClientRects()].sort((a, b) => b.width - a.width)
    return widest && widest.width > 0 ? [{ text: /^\s$/.test(text) ? ' ' : text, parent: node.parentElement!, ...rectOn(brush, widest) }] : []
  })
}

function applyStyleOf({ context }: Brush, element: Element): void {
  const { fontStyle, fontWeight, fontSize, fontFamily, letterSpacing, color } = getComputedStyle(element)
  context.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`
  context.fillStyle = color
  context.textBaseline = 'alphabetic'
  context.textAlign = 'left'
  if ('letterSpacing' in context) context.letterSpacing = letterSpacing === 'normal' ? '0px' : letterSpacing
}

function writeOn({ context }: Brush, text: string, x: number, line: Rect): void {
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText(text)
  context.fillText(text, x, line.y + (line.height - ascent - descent) / 2 + ascent)
}

function paintLetters(brush: Brush, letters: readonly PlacedLetter[]): void {
  const canSpaceLetters = 'letterSpacing' in brush.context
  for (const run of joinLines(letters, (a, b) => canSpaceLetters && a.parent === b.parent)) {
    const first = run[0]!
    applyStyleOf(brush, first.parent)
    writeOn(brush, run.map(({ text }) => text).join(''), first.x, first)
  }
}

export function paintOwnText(brush: Brush, element: Element): void {
  for (const node of element.childNodes) if (node instanceof Text) paintLetters(brush, readLetters(brush, node))
}

export const isCutWithEllipsis = (style: CSSStyleDeclaration) =>
  style.textOverflow === 'ellipsis' || !['', 'none'].includes(style.getPropertyValue('-webkit-line-clamp'))

export function paintCutText(brush: Brush, element: Element): void {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const all: PlacedLetter[] = []
  while (walker.nextNode()) all.push(...readLetters(brush, walker.currentNode as Text))
  applyStyleOf(brush, element)
  const box = rectOn(brush, element.getBoundingClientRect())
  const { letters, ellipsis } = cutToFit(all, box, brush.context.measureText(ELLIPSIS).width)
  paintLetters(brush, letters)
  if (!ellipsis) return
  applyStyleOf(brush, ellipsis.line.parent)
  writeOn(brush, ELLIPSIS, ellipsis.x, ellipsis.line)
}
