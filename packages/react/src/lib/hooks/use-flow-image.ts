import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CanvasLayout } from '../../model/canvas-layout'
import { flowImageFileName, pictureOfFlow, type FlowPicture } from '../../model/flow-image'
import { copyPngOrSave, savePng, type Delivery } from '../deliver'
import { drawFlowImage, FlowTooLargeError, type FlowImage } from '../flow-image'

export type FlowImageNotice =
  | { status: 'making' }
  | { status: Delivery; unreadableCount: number }
  | { status: 'tooLarge' }

interface Order {
  flowId: string
  picture: FlowPicture
  finish: (world: HTMLElement) => void
  fail: (reason: Error) => void
}

export interface FlowImages {
  busyFlowId: string | null
  sheet: { layout: CanvasLayout; onReady: (world: HTMLElement) => void } | null
  notice: FlowImageNotice | null
  make: (flowId: string, action: 'save' | 'copy') => void
  dismissNotice: () => void
}

const DELIVER = { save: savePng, copy: copyPngOrSave }

async function describeResult(delivery: Delivery, image: Promise<FlowImage>): Promise<FlowImageNotice> {
  try {
    const { unreadableCount } = await image
    return { status: delivery, unreadableCount }
  } catch (reason) {
    return reason instanceof FlowTooLargeError ? { status: 'tooLarge' } : { status: 'failed', unreadableCount: 0 }
  }
}

export function useFlowImage(layout: CanvasLayout, mapName: string): FlowImages {
  const [order, setOrder] = useState<Order | null>(null)
  const [notice, setNotice] = useState<FlowImageNotice | null>(null)
  const running = useRef<Order | null>(null)
  const shown = useRef({ layout, mapName })
  useLayoutEffect(() => {
    shown.current = { layout, mapName }
  })
  useEffect(() => () => running.current?.fail(new Error('The canvas was closed')), [])

  const make = useCallback((flowId: string, action: 'save' | 'copy') => {
    const { layout: current, mapName: name } = shown.current
    const picture = pictureOfFlow(current, flowId)
    const lane = picture?.layout.lanes[0]
    if (running.current || !picture || !lane) return
    const image = new Promise<FlowImage>((resolve, reject) => {
      running.current = { flowId, picture, finish: (world) => resolve(drawFlowImage(world, picture.area)), fail: reject }
    })
    setOrder(running.current)
    setNotice({ status: 'making' })
    const png = image.then((made) => made.png)
    void DELIVER[action](png, flowImageFileName(name, lane.title, flowId))
      .then((delivery) => describeResult(delivery, image))
      .then((result) => {
        running.current = null
        setOrder(null)
        setNotice(result)
      })
  }, [])
  const dismissNotice = useCallback(() => setNotice(null), [])

  const sheet = useMemo(() => order && { layout: order.picture.layout, onReady: order.finish }, [order])
  return { busyFlowId: order?.flowId ?? null, sheet, notice, make, dismissNotice }
}
