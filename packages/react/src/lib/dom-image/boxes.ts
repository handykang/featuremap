import type { Rect, Size } from '../../model/minimap'
import { sizeOfImage } from '../story-image'
import { isClear, rectOn, type Brush } from './brush'

interface Sides {
  top: number
  right: number
  bottom: number
  left: number
}

interface RoundedRect extends Rect {
  radii: Array<{ x: number; y: number }>
}

interface Shadow {
  color: string
  x: number
  y: number
  blur: number
  spread: number
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const
const CORNERS = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius']
const TOUCHING = [['left', 'top'], ['right', 'top'], ['right', 'bottom'], ['left', 'bottom']] as const
const DASH = 3
const BETWEEN_SHADOWS = /,(?![^(]*\))/
const LENGTH = /-?[\d.]+(?:e[+-]?\d+)?px/g
const OFF_PICTURE = 50_000

function readSides(style: CSSStyleDeclaration, nameOf: (side: string) => string): Sides {
  const [top = 0, right = 0, bottom = 0, left = 0] = SIDES.map((side) => parseFloat(style.getPropertyValue(nameOf(side))) || 0)
  return { top, right, bottom, left }
}

function readRadius(text: string, side: number): number {
  const value = parseFloat(text) || 0
  return Math.min(text.endsWith('%') ? (value / 100) * side : value, side / 2)
}

function outlineOf(rect: Rect, style: CSSStyleDeclaration): RoundedRect {
  const radii = CORNERS.map((corner) => {
    const [x = '0', y = x] = style.getPropertyValue(corner).split(' ')
    return { x: readRadius(x, rect.width), y: readRadius(y, rect.height) }
  })
  return { ...rect, radii }
}

function inset({ x, y, width, height, radii }: RoundedRect, sides: Sides): RoundedRect {
  return {
    x: x + sides.left,
    y: y + sides.top,
    width: Math.max(0, width - sides.left - sides.right),
    height: Math.max(0, height - sides.top - sides.bottom),
    radii: radii.map((radius, corner) => {
      const [across, along] = TOUCHING[corner]!
      return radius.x === 0 || radius.y === 0 ? radius : { x: Math.max(0, radius.x - sides[across]), y: Math.max(0, radius.y - sides[along]) }
    }),
  }
}

const everySide = (amount: number): Sides => ({ top: amount, right: amount, bottom: amount, left: amount })

function pathOf(...boxes: RoundedRect[]): Path2D {
  const path = new Path2D()
  for (const { x, y, width, height, radii } of boxes) path.roundRect(x, y, width, height, radii)
  return path
}

function readShadows(text: string): Shadow[] {
  return text.split(BETWEEN_SHADOWS).flatMap((part) => {
    const [x = 0, y = 0, blur = 0, spread = 0] = (part.match(LENGTH) ?? []).map(parseFloat)
    const color = part.replace(LENGTH, '').trim()
    return isClear(color) || part.includes('inset') ? [] : [{ color, x, y, blur, spread }]
  })
}

function paintShadow({ context, scale }: Brush, box: RoundedRect, { color, x, y, blur, spread }: Shadow): void {
  const caster = inset({ ...box, x: box.x + x, y: box.y + y }, everySide(-spread))
  context.save()
  if (blur === 0) {
    context.fillStyle = color
    context.fill(pathOf(caster, box), 'evenodd')
  } else {
    const reach = everySide(-(blur * 2 + Math.abs(x) + Math.abs(y) + Math.max(0, spread)))
    context.clip(pathOf(inset(box, reach), box), 'evenodd')
    context.shadowColor = color
    context.shadowBlur = blur * scale
    context.shadowOffsetX = OFF_PICTURE * scale
    context.fillStyle = '#000'
    context.fill(pathOf({ ...caster, x: caster.x - OFF_PICTURE }))
  }
  context.restore()
}

function paintBorder({ context }: Brush, box: RoundedRect, sides: Sides, style: CSSStyleDeclaration): void {
  const side = SIDES.find((name) => sides[name] > 0)
  if (!side) return
  const color = style.getPropertyValue(`border-${side}-color`)
  if (isClear(color)) return
  const width = sides[side]
  if (style.getPropertyValue(`border-${side}-style`) !== 'dashed') {
    context.fillStyle = color
    context.fill(pathOf(box, inset(box, sides)), 'evenodd')
    return
  }
  context.save()
  context.strokeStyle = color
  context.lineWidth = width
  context.setLineDash([width * DASH, width * DASH])
  context.stroke(pathOf(inset(box, everySide(width / 2))))
  context.restore()
}

export function paintBox(brush: Brush, element: Element, style: CSSStyleDeclaration): void {
  const box = outlineOf(rectOn(brush, element.getBoundingClientRect()), style)
  for (const shadow of readShadows(style.boxShadow).reverse()) paintShadow(brush, box, shadow)
  if (!isClear(style.backgroundColor)) {
    brush.context.fillStyle = style.backgroundColor
    brush.context.fill(pathOf(box))
  }
  paintBorder(brush, box, readSides(style, (side) => `border-${side}-width`), style)
}

export function clipToBox(brush: Brush, element: Element, style: CSSStyleDeclaration): void {
  const box = outlineOf(rectOn(brush, element.getBoundingClientRect()), style)
  brush.context.clip(pathOf(inset(box, readSides(style, (side) => `border-${side}-width`))))
}

export function fitPicture(box: Rect, { width, height }: Size, fit: string, [left, top]: readonly [number, number]): Rect {
  const ratios = [box.width / width, box.height / height]
  const ratio = fit === 'cover' ? Math.max(...ratios) : Math.min(...ratios)
  const drawn = { width: width * ratio, height: height * ratio }
  return { x: box.x + (box.width - drawn.width) * left, y: box.y + (box.height - drawn.height) * top, ...drawn }
}

export function paintPicture(brush: Brush, element: HTMLImageElement, style: CSSStyleDeclaration): void {
  const picture = brush.pictures.get(element)
  if (!picture) return
  const box = inset(outlineOf(rectOn(brush, element.getBoundingClientRect()), style), readSides(style, (side) => `border-${side}-width`))
  const [left = 0.5, top = 0.5] = style.objectPosition.split(' ').map((share) => parseFloat(share) / 100)
  const { x, y, width, height } = fitPicture(box, sizeOfImage(picture), style.objectFit, [left, top])
  brush.context.save()
  brush.context.clip(pathOf(box))
  brush.context.drawImage(picture, x, y, width, height)
  brush.context.restore()
}
