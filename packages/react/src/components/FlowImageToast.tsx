import { LoaderCircle } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { DELIVERY_TEXT } from '../lib/deliver'
import type { FlowImageNotice } from '../lib/hooks/use-flow-image'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import type { ViewerTextKey } from '../model/viewer-text'
import { CanvasToast, CanvasToastArea } from './CanvasToast'

const NOTICE_TEXT: Record<FlowImageNotice['status'], ViewerTextKey> = { ...DELIVERY_TEXT, making: 'savingPng', tooLarge: 'flowTooLarge' }
const SHORT_MS = 5000
const LONG_MS = 9000

const countLeftOut = (notice: FlowImageNotice) => ('unreadableCount' in notice ? notice.unreadableCount : 0)

export function FlowImageToast({ notice, onDismiss }: { notice: FlowImageNotice | null; onDismiss: () => void }): ReactNode {
  const t = useViewerText()
  const isMaking = notice?.status === 'making'
  const leftOut = notice ? countLeftOut(notice) : 0
  const isPlain = (notice?.status === 'saved' || notice?.status === 'copied') && leftOut === 0
  useEffect(() => {
    if (!notice || isMaking) return
    const timer = setTimeout(onDismiss, isPlain ? SHORT_MS : LONG_MS)
    return () => clearTimeout(timer)
  }, [notice, isMaking, isPlain, onDismiss])
  return (
    <CanvasToastArea>
      {notice && (
        <CanvasToast data-flow-image-notice={notice.status} data-left-out={leftOut} className="py-2">
          {isMaking && <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />}
          <span className="keep-words">
            {[t(NOTICE_TEXT[notice.status]), ...(leftOut > 0 ? [t(leftOut === 1 ? 'oneImageLeftOut' : 'imagesLeftOut', { count: leftOut })] : [])].join(' ')}
          </span>
        </CanvasToast>
      )}
    </CanvasToastArea>
  )
}
