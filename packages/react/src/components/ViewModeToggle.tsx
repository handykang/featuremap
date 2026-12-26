import { GalleryHorizontalEnd, LayoutGrid, List } from 'lucide-react'
import { Tooltip } from '../ui/tooltip'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { cn } from '../lib/utils'
import type { ViewerMode } from './TopControlBar'

export function ViewModeToggle({
  viewMode,
  storyCount,
  isPicking,
  onViewModeChange,
  onTogglePicking,
}: {
  viewMode: ViewerMode
  storyCount: number
  isPicking: boolean
  onViewModeChange: (mode: ViewerMode) => void
  onTogglePicking: () => void
}) {
  return (
    <div
      className={cn(
        'glass absolute left-4 z-20 flex items-center gap-1 rounded-xl p-1',
        viewMode === 'canvas' ? 'bottom-[68px] @min-[900px]:bottom-4' : 'bottom-4',
      )}
    >
      <Tabs value={viewMode} onValueChange={(next) => onViewModeChange(next)} variant="segment">
        <TabsList className="h-8 rounded-lg bg-muted/70 p-0.5">
          <TabsTrigger value="list" className="h-7 gap-1 rounded-md px-2.5 text-xs font-medium">
            <List className="size-3.5" />
            List
          </TabsTrigger>
          <TabsTrigger value="canvas" className="h-7 gap-1 rounded-md px-2.5 text-xs font-medium">
            <LayoutGrid className="size-3.5" />
            Canvas
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <Tooltip content="Storyline (S)" side="right">
        <button
          type="button"
          aria-label="Storyline"
          aria-pressed={isPicking}
          onClick={onTogglePicking}
          className={cn(
            'relative inline-flex size-8 shrink-0 items-center justify-center rounded-lg outline-none transition-[background-color,color,scale] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.94] motion-reduce:transition-none',
            isPicking ? 'bg-primary text-primary-foreground' : 'text-secondary-foreground hover:bg-muted',
          )}
        >
          <GalleryHorizontalEnd className="size-4" />
          {storyCount > 0 && !isPicking && (
            <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold tabular-nums text-primary-foreground">
              {storyCount}
            </span>
          )}
        </button>
      </Tooltip>
    </div>
  )
}
