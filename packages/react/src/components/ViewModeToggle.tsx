import type { ReactNode } from 'react'
import type { Replay } from '@featuremap/schema/browser'
import { Eye, GalleryHorizontalEnd, LayoutGrid, List, Play } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { Tooltip } from '../ui/tooltip'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { ViewerTextKey } from '../model/viewer-text'
import type { ViewerMode } from './TopControlBar'

export const VIEW_TOGGLE_PLACE = {
  base: 'glass absolute left-4 z-20 flex items-center gap-1 rounded-xl p-1',
  canvas: 'bottom-[68px] @min-[900px]:bottom-4',
  list: 'bottom-4',
} as const

const BAR_BUTTON =
  'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-secondary-foreground outline-none transition-[background-color,color,scale] duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] motion-reduce:transition-none data-[state=open]:bg-muted'

export function ViewTabs({
  viewMode,
  canvasLabel,
  onViewModeChange,
}: {
  viewMode: ViewerMode
  canvasLabel: ViewerTextKey
  onViewModeChange: (mode: ViewerMode) => void
}): ReactNode {
  const t = useViewerText()
  return (
    <Tabs value={viewMode} onValueChange={(next) => onViewModeChange(next)} variant="segment">
      <TabsList className="h-8 rounded-lg bg-muted/70 p-0.5">
        <TabsTrigger value="list" className="h-7 gap-1 rounded-md px-2.5 text-xs font-medium">
          <List className="size-3.5" />
          {t('list')}
        </TabsTrigger>
        <TabsTrigger value="canvas" className="h-7 gap-1 rounded-md px-2.5 text-xs font-medium">
          <LayoutGrid className="size-3.5" />
          {t(canvasLabel)}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}

export function ViewModeToggle({
  viewMode,
  storyCount,
  isPicking,
  replays,
  onViewModeChange,
  onTogglePicking,
  onOpenReplay,
  onPreviewStory,
}: {
  viewMode: ViewerMode
  storyCount: number
  isPicking: boolean
  replays: readonly Replay[]
  onViewModeChange: (mode: ViewerMode) => void
  onTogglePicking: () => void
  onOpenReplay: (replay: Replay) => void
  onPreviewStory?: () => void
}): ReactNode {
  const t = useViewerText()
  return (
    <div
      className={cn(VIEW_TOGGLE_PLACE.base, VIEW_TOGGLE_PLACE[viewMode])}
    >
      <ViewTabs viewMode={viewMode} onViewModeChange={onViewModeChange} canvasLabel="canvas" />
      <Tooltip content={`${t('storyline')} (S)`} side="top">
        <button
          type="button"
          aria-label={t('storyline')}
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
      <ReplayMenu replays={replays} onOpenReplay={onOpenReplay} />
      {onPreviewStory && (
        <Tooltip content={t('storylinePreview')} side="top">
          <button type="button" aria-label={t('storylinePreview')} onClick={onPreviewStory} className={BAR_BUTTON}>
            <Eye className="size-3.5" />
            <span className="@max-[479px]:hidden">{t('preview')}</span>
          </button>
        </Tooltip>
      )}
    </div>
  )
}

export function ReplayMenu({ replays, onOpenReplay }: { replays: readonly Replay[]; onOpenReplay: (replay: Replay) => void }): ReactNode {
  const t = useViewerText()
  const [only] = replays
  if (!only) return null
  const label = (
    <>
      <Play className="size-3.5 fill-current" />
      {t('replay')}
    </>
  )
  if (replays.length === 1) {
    return (
      <Tooltip content={<MapText>{only.title}</MapText>} side="top">
        <button type="button" onClick={() => onOpenReplay(only)} className={BAR_BUTTON}>
          {label}
        </button>
      </Tooltip>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <button type="button" className={BAR_BUTTON}>
          {label}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={12} className="min-w-44 bg-popover">
        {replays.map((replay) => (
          <DropdownMenuItem key={replay.id} onSelect={() => onOpenReplay(replay)}>
            <MapText>{replay.title}</MapText>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
