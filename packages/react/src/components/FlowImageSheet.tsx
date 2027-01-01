import type { Language } from '@featuremap/schema/browser'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { CanvasLayout } from '../model/canvas-layout'
import { CanvasBoard, type CanvasBoardProps } from './CanvasBoard'

export type FlowImageBoard = Pick<CanvasBoardProps, 'meta' | 'storyFlow' | 'cardChangesByKey' | 'useChangesByKey' | 'resolveImageUrl'>

interface FlowImageSheetProps {
  board: FlowImageBoard
  layout: CanvasLayout
  language: Language
  onReady: (world: HTMLElement) => void
}

const LONGEST_IMAGE_WAIT_MS = 15_000
const NO_HOSTS: [] = []
const doNothing = () => undefined

function whenImagesSettle(root: HTMLElement, onSettled: () => void): () => void {
  const waiting = new Set<EventTarget>(root.querySelectorAll('img'))
  const settle = ({ target }: Event) => {
    if (target && waiting.delete(target) && waiting.size === 0) onSettled()
  }
  root.addEventListener('load', settle, true)
  root.addEventListener('error', settle, true)
  for (const image of root.querySelectorAll('img')) image.loading = 'eager'
  const timer = setTimeout(onSettled, waiting.size === 0 ? 0 : LONGEST_IMAGE_WAIT_MS)
  return () => {
    clearTimeout(timer)
    root.removeEventListener('load', settle, true)
    root.removeEventListener('error', settle, true)
  }
}

export function FlowImageSheet({ board, layout, language, onReady }: FlowImageSheetProps): ReactNode {
  const worldRef = useRef<HTMLDivElement>(null)
  const [areImagesSettled, setImagesSettled] = useState(false)
  const readyRef = useRef(onReady)
  useLayoutEffect(() => whenImagesSettle(worldRef.current!, () => setImagesSettled(true)), [])
  useEffect(() => {
    if (areImagesSettled) readyRef.current(worldRef.current!)
  }, [areImagesSettled])

  return (
    <div aria-hidden inert lang={language} data-flow-image-sheet="" className="pointer-events-none fixed top-0 left-0 size-0 overflow-hidden">
      <div ref={worldRef} data-zoom="near" className="fm-world group/world relative" style={{ width: layout.width, height: layout.height }}>
        <CanvasBoard
          {...board}
          layout={layout}
          hostFlows={NO_HOSTS}
          currentKey={null}
          currentReusedCardId={null}
          isSpotlit={false}
          describedKey={null}
          popoverId=""
          picking={null}
          onHoverCard={doNothing}
          onLeaveCard={doNothing}
          onSelectCard={doNothing}
          onOpenFlow={doNothing}
          onOpenUse={doNothing}
        />
      </div>
    </div>
  )
}
