import { LayoutGrid, List } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import type { ViewerMode } from './TopControlBar'

export function ViewModeToggle({
  viewMode,
  onViewModeChange,
}: {
  viewMode: ViewerMode
  onViewModeChange: (mode: ViewerMode) => void
}) {
  return (
    <div className="glass absolute bottom-4 left-4 z-20 rounded-xl p-1">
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
    </div>
  )
}
