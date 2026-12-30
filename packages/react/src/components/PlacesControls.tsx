import { RotateCcw } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { PlacesNotice } from '../lib/hooks/use-card-places'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { ViewerTextKey } from '../model/viewer-text'

export type ResetPlace = 'roomy' | 'crowded' | 'raised'

const RESET_PLACE: Record<ResetPlace, string> = {
  roomy: 'bottom-[52px]',
  crowded: 'bottom-[52px]',
  raised: 'bottom-[96px]',
}

export function OriginalPlacesButton({ count, place, onReset }: { count: number; place: ResetPlace; onReset: () => void }): ReactNode {
  const t = useViewerText()
  return (
    <button
      type="button"
      data-original-places=""
      aria-label={t('originalPlacesCount', { count })}
      title={t('originalPlaces')}
      onClick={onReset}
      className={cn(
        'glass pointer-events-auto absolute right-0 flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl px-3 text-[12.5px] font-semibold whitespace-nowrap text-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring',
        RESET_PLACE[place],
        '@min-[760px]:right-[188px] @min-[900px]:right-auto @min-[900px]:bottom-[52px] @min-[1100px]:static @min-[1100px]:h-11 @min-[1100px]:rounded-2xl',
      )}
    >
      <RotateCcw aria-hidden className="size-4 text-primary" />
      <span className={cn(place === 'crowded' && '@max-[479px]:hidden')}>{t('originalPlaces')}</span>
      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] tabular-nums text-accent-foreground">{count}</span>
    </button>
  )
}

const NOTICE_TEXT: Record<PlacesNotice['kind'], ViewerTextKey> = { saved: 'placesSaved', unsaved: 'placesUnsaved', reset: 'placesReset' }
const NOTICE_MS: Record<PlacesNotice['kind'], number> = { saved: 5000, unsaved: 9000, reset: 9000 }

export function PlacesNoticeToast({ notice, onUndo, onDismiss }: { notice: PlacesNotice | null; onUndo: () => void; onDismiss: () => void }): ReactNode {
  const t = useViewerText()
  const [heldNotice, setHeldNotice] = useState<PlacesNotice | null>(null)
  const isHeld = notice !== null && heldNotice === notice
  useEffect(() => {
    if (!notice || isHeld) return
    const timer = setTimeout(onDismiss, NOTICE_MS[notice.kind])
    return () => clearTimeout(timer)
  }, [notice, isHeld, onDismiss])
  return (
    <div
      role="status"
      data-canvas-ui="true"
      className="pointer-events-none absolute inset-x-4 bottom-[172px] z-40 flex justify-center @min-[900px]:bottom-[116px] @min-[1100px]:bottom-[72px]"
    >
      {notice && (
        <div
          data-places-notice={notice.kind}
          onPointerEnter={() => setHeldNotice(notice)}
          onPointerLeave={() => setHeldNotice(null)}
          onFocus={() => setHeldNotice(notice)}
          onBlur={() => setHeldNotice(null)}
          className="pointer-events-auto flex min-h-10 max-w-full items-center gap-3 rounded-xl bg-foreground px-4 text-[12.5px] font-medium text-background shadow-xl"
        >
          <span className="keep-words">{t(NOTICE_TEXT[notice.kind])}</span>
          {notice.kind === 'reset' && (
            <button
              type="button"
              onClick={onUndo}
              className="-mr-2 h-8 shrink-0 cursor-pointer rounded-lg px-2 font-semibold whitespace-nowrap underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10"
            >
              {t('undo')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
