import { isClear, rectOn, type Brush } from './brush'

const SHAPES = 'path, circle, ellipse, rect, line, polyline, polygon'
const MARKER_ID = /#([^"')]+)/
const JUST_BEFORE_END = 1

function pathOfShape(shape: SVGElement): Path2D {
  const number = (name: string) => Number(shape.getAttribute(name) ?? 0)
  const path = new Path2D()
  switch (shape.tagName) {
    case 'path':
      return new Path2D(shape.getAttribute('d') ?? '')
    case 'circle':
      path.arc(number('cx'), number('cy'), number('r'), 0, Math.PI * 2)
      return path
    case 'ellipse':
      path.ellipse(number('cx'), number('cy'), number('rx'), number('ry'), 0, 0, Math.PI * 2)
      return path
    case 'rect':
      path.roundRect(number('x'), number('y'), number('width'), number('height'), number('rx') || number('ry'))
      return path
    case 'line':
      path.moveTo(number('x1'), number('y1'))
      path.lineTo(number('x2'), number('y2'))
      return path
    default:
      return new Path2D(`M${shape.getAttribute('points') ?? ''}${shape.tagName === 'polygon' ? 'Z' : ''}`)
  }
}

function paintArrow(context: CanvasRenderingContext2D, line: SVGGeometryElement, style: CSSStyleDeclaration): void {
  const id = MARKER_ID.exec(style.markerEnd)?.[1]
  const marker = id && line.ownerDocument.getElementById(id)
  const shape = marker && marker.querySelector<SVGElement>(SHAPES)
  if (!(marker instanceof SVGMarkerElement) || !shape) return
  const length = line.getTotalLength()
  const [before, end] = [line.getPointAtLength(length - JUST_BEFORE_END), line.getPointAtLength(length)]
  const size = (marker.markerWidth.baseVal.value / marker.viewBox.baseVal.width) * parseFloat(style.strokeWidth)
  context.save()
  context.translate(end.x, end.y)
  context.rotate(Math.atan2(end.y - before.y, end.x - before.x))
  context.scale(size, size)
  context.translate(-marker.refX.baseVal.value, -marker.refY.baseVal.value)
  context.fillStyle = getComputedStyle(shape).fill
  context.fill(pathOfShape(shape))
  context.restore()
}

export function paintDrawing(brush: Brush, svg: SVGSVGElement): void {
  const { context } = brush
  const { x, y, width, height } = rectOn(brush, svg.getBoundingClientRect())
  const view = svg.viewBox.baseVal
  const zoom = view && view.width > 0 ? Math.min(width / view.width, height / view.height) : 1
  const alpha = context.globalAlpha
  context.save()
  context.translate(x, y)
  context.scale(zoom, zoom)
  for (const shape of svg.querySelectorAll<SVGGeometryElement>(SHAPES)) {
    if (shape.closest('defs')) continue
    const style = getComputedStyle(shape)
    const path = pathOfShape(shape)
    context.globalAlpha = alpha * Number(style.opacity)
    if (!isClear(style.fill)) {
      context.fillStyle = style.fill
      context.fill(path)
    }
    if (!isClear(style.stroke)) {
      context.strokeStyle = style.stroke
      context.lineWidth = parseFloat(style.strokeWidth)
      context.lineCap = style.strokeLinecap as CanvasLineCap
      context.lineJoin = style.strokeLinejoin as CanvasLineJoin
      context.setLineDash(style.strokeDasharray === 'none' ? [] : style.strokeDasharray.split(/[ ,]+/).map(parseFloat))
      context.stroke(path)
    }
    if (shape.hasAttribute('marker-end')) paintArrow(context, shape, style)
  }
  context.restore()
}
