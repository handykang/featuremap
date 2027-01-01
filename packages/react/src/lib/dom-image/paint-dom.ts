import { clipToBox, paintBox, paintPicture } from './boxes'
import type { Brush } from './brush'
import { paintDrawing } from './drawings'
import { isCutWithEllipsis, paintCutText, paintOwnText } from './text'

const isClipped = ({ overflowX, overflowY }: CSSStyleDeclaration) => overflowX !== 'visible' || overflowY !== 'visible'

function isForScreenReaders(element: Element, style: CSSStyleDeclaration): boolean {
  const { width, height } = element.getBoundingClientRect()
  return style.position === 'absolute' && width <= 1 && height <= 1 && isClipped(style)
}

function paintElement(brush: Brush, element: Element, paintLater: ((paint: () => void) => void) | null): void {
  const { context } = brush
  const style = getComputedStyle(element)
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 || isForScreenReaders(element, style)) return
  const alpha = context.globalAlpha * Number(style.opacity)
  const paint = (later: typeof paintLater) => {
    context.save()
    context.globalAlpha = alpha
    if (element instanceof SVGSVGElement) paintDrawing(brush, element)
    else {
      paintBox(brush, element, style)
      const hasClip = isClipped(style)
      if (element instanceof HTMLImageElement) paintPicture(brush, element, style)
      else {
        if (hasClip) clipToBox(brush, element, style)
        if (isCutWithEllipsis(style)) paintCutText(brush, element)
        else {
          paintOwnText(brush, element)
          for (const child of element.children) paintElement(brush, child, hasClip ? null : later)
        }
      }
    }
    context.restore()
  }
  if (paintLater && Number(style.zIndex) > 0) paintLater(() => paint(null))
  else paint(paintLater)
}

export function paintDom(brush: Brush, root: Element): void {
  const onTop: Array<() => void> = []
  for (const child of root.children) paintElement(brush, child, (paint) => onTop.push(paint))
  for (const paint of onTop) paint()
}
