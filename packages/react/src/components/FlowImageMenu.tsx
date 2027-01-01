import { Copy, Download, ImageDown, LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { canCopyPng } from '../lib/deliver'
import { cn } from '../lib/utils'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { LANE_CHIP } from './UsedIn'

export type FlowImageAction = 'save' | 'copy'

export interface FlowImageMenuProps {
  flowId: string
  flowTitle: string
  isBusy: boolean
  className?: string
  onPick: (flowId: string, action: FlowImageAction) => void
}

const FINGER_ROOM = 'relative after:absolute pointer-coarse:after:-inset-[1em]'

export function FlowImageMenu({ flowId, flowTitle, isBusy, className, onPick }: FlowImageMenuProps): ReactNode {
  const t = useViewerText()
  const label = t('flowImage', { title: flowTitle })
  const Icon = isBusy ? LoaderCircle : ImageDown
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={isBusy}>
        <button
          type="button"
          data-canvas-ui="true"
          data-flow-image={flowId}
          aria-label={label}
          aria-disabled={isBusy || undefined}
          title={label}
          className={cn(LANE_CHIP, 'shrink-0 px-[0.35em]', FINGER_ROOM, className)}
        >
          <Icon aria-hidden className={cn('size-[1.25em]', isBusy && 'animate-spin motion-reduce:animate-none')} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[180px] max-w-[calc(100vw-24px)] bg-popover">
        <DropdownMenuItem onSelect={() => onPick(flowId, 'save')}>
          <Download aria-hidden />
          {t('savePng')}
        </DropdownMenuItem>
        {canCopyPng() && (
          <DropdownMenuItem onSelect={() => onPick(flowId, 'copy')}>
            <Copy aria-hidden />
            {t('copyPng')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
