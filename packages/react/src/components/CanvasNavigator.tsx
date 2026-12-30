import type { ReactNode } from 'react'
import type { Meta } from '@featuremap/schema/browser'
import { ChevronLeft, ChevronRight, Focus, Maximize2, Minus, Plus, type LucideIcon } from 'lucide-react'
import { useCameraValue, type CameraController } from '../lib/hooks/use-canvas-camera'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useIsReader } from '../lib/reader'
import { cn } from '../lib/utils'
import { formatCardCount, stepIndex, type NavigatorCard } from '../model/card-navigator'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { Tooltip } from '../ui/tooltip'
import { CardTickRail } from './CardTickRail'

const ZOOM_PRESETS = [50, 100, 150, 200]

export interface CanvasNavigatorProps {
  meta: Meta
  cards: NavigatorCard[]
  currentIndex: number
  besideIndex: number
  pickedKeys?: ReadonlyMap<string, number>
  isFocusMode: boolean
  camera: CameraController
  resolveImageUrl?: (path: string) => string
  onPick: (index: number) => void
  onFit: () => void
  onToggleFocus: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomTo: (zoom: number) => void
  children?: ReactNode
}

export function CanvasNavigator({
  meta,
  cards,
  currentIndex,
  besideIndex,
  pickedKeys,
  isFocusMode,
  camera,
  resolveImageUrl,
  onPick,
  onFit,
  onToggleFocus,
  onZoomIn,
  onZoomOut,
  onZoomTo,
  children,
}: CanvasNavigatorProps): ReactNode {
  const t = useViewerText()
  const isReader = useIsReader()
  const count = cards.length
  const hasCurrent = currentIndex >= 0
  const pickStep = (step: 1 | -1) => {
    const next = stepIndex(currentIndex, step, count, besideIndex)
    if (next >= 0 && next !== currentIndex) onPick(next)
  }

  return (
    <div
      data-canvas-ui="true"
      className="pointer-events-none absolute inset-x-4 bottom-4 z-30 flex justify-center gap-2 @min-[900px]:inset-x-[232px]"
    >
      <div
        role="toolbar"
        aria-label={t('canvasNavigation')}
        className="glass pointer-events-auto flex h-11 min-w-0 max-w-full cursor-default items-center gap-0.5 rounded-2xl px-1.5"
      >
        <BarButton
          icon={ChevronLeft}
          label={t('previousCard')}
          hint="←"
          isUnavailable={count === 0 || currentIndex === 0}
          onClick={() => pickStep(-1)}
        />
        <CardTickRail
          meta={meta}
          cards={cards}
          currentIndex={currentIndex}
          pickedKeys={pickedKeys}
          resolveImageUrl={resolveImageUrl}
          onPick={onPick}
        />
        <span
          data-testid="card-position"
          className="min-w-[58px] shrink-0 text-center font-mono text-[11.5px] font-semibold tabular-nums whitespace-nowrap text-foreground"
        >
          {hasCurrent ? `${currentIndex + 1}/${count}` : formatCardCount(count, t)}
        </span>
        <BarButton
          icon={ChevronRight}
          label={t('nextCard')}
          hint="→"
          isUnavailable={count === 0 || currentIndex === count - 1}
          onClick={() => pickStep(1)}
        />
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
        <BarButton icon={Maximize2} label={t('fitCanvas')} hint="0" onClick={onFit} />
        {!isReader && (
          <BarButton
            icon={Focus}
            label={t('focusCard')}
            hint="F"
            isPressed={isFocusMode}
            isUnavailable={count === 0}
            onClick={onToggleFocus}
          />
        )}
        <div className={cn('shrink-0 items-center @min-[640px]:flex', isReader ? 'flex' : 'hidden')}>
          <span aria-hidden className="mx-1 h-4 w-px bg-border" />
          <BarButton icon={Minus} label={t('zoomOut')} hint="−" onClick={onZoomOut} />
          <span className="hidden @min-[640px]:contents">
            <ZoomMenu camera={camera} onFit={onFit} onZoomTo={onZoomTo} />
          </span>
          <BarButton icon={Plus} label={t('zoomIn')} hint="+" onClick={onZoomIn} />
        </div>
      </div>
      {children}
    </div>
  )
}

function BarButton({
  icon: Icon,
  label,
  hint,
  isPressed,
  isUnavailable = false,
  onClick,
}: {
  icon: LucideIcon
  label: string
  hint: string
  isPressed?: boolean
  isUnavailable?: boolean
  onClick: () => void
}) {
  return (
    <Tooltip content={`${label} (${hint})`} side="top">
      <button
        type="button"
        aria-label={label}
        aria-pressed={isPressed}
        aria-disabled={isUnavailable || undefined}
        onClick={isUnavailable ? undefined : onClick}
        className={cn(
          'inline-flex size-8 shrink-0 items-center justify-center rounded-lg outline-none transition-[background-color,color,scale] duration-150 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-10',
          isPressed ? 'bg-primary text-primary-foreground' : 'text-secondary-foreground hover:bg-muted',
          isUnavailable ? 'cursor-default opacity-35 hover:bg-transparent' : 'active:scale-[0.94]',
        )}
      >
        <Icon className="size-4" />
      </button>
    </Tooltip>
  )
}

function ZoomMenu({
  camera,
  onFit,
  onZoomTo,
}: Pick<CanvasNavigatorProps, 'camera' | 'onFit' | 'onZoomTo'>) {
  const t = useViewerText()
  const percent = useCameraValue(camera, ({ zoom }) => Math.round(zoom * 100))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <button
          type="button"
          aria-label={t('zoomLevel', { percent })}
          className="h-8 min-w-[50px] rounded-lg px-1.5 text-center font-mono text-[11.5px] font-semibold tabular-nums text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
        >
          {percent}%
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="center" sideOffset={12} className="min-w-36 bg-popover">
        <DropdownMenuItem onSelect={onFit}>
          {t('fit')}
          <DropdownMenuShortcut>0</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={String(percent)} onValueChange={(value) => onZoomTo(Number(value) / 100)}>
          {ZOOM_PRESETS.map((preset) => (
            <DropdownMenuRadioItem key={preset} value={String(preset)} closeOnSelect className="tabular-nums">
              {preset}%
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
