import type { DiffSummary, Meta } from '@featuremap/schema/browser'
import type { ReactNode } from 'react'
import { GitCompareArrows, Layers, LayoutGrid, List, Search } from 'lucide-react'
import type { VersionOption } from '../model/versions'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { Switch } from '../ui/switch'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { ThemeToggle } from '../ui/theme-toggle'
import { Tooltip } from '../ui/tooltip'
import { cn } from '../lib/utils'

export type ViewerMode = 'list' | 'canvas'

export interface TopControlBarProps {
  meta: Meta
  activeGroupLabel: string
  activeFlowLabel: string
  versions: VersionOption[]
  comparableBaseVersions: VersionOption[]
  targetVersion: string
  baseVersion: string | null
  isDiffEnabled: boolean
  diffSummary: DiffSummary
  viewMode: ViewerMode
  onTargetVersionChange: (version: string) => void
  onBaseVersionChange: (version: string) => void
  onDiffToggle: (checked: boolean) => void
  onViewModeChange: (mode: ViewerMode) => void
  onOpenSearch: () => void
  headerExtra?: ReactNode
  shareAction?: ReactNode
}

export function TopControlBar({
  meta,
  activeGroupLabel,
  activeFlowLabel,
  versions,
  comparableBaseVersions,
  targetVersion,
  baseVersion,
  isDiffEnabled,
  diffSummary,
  viewMode,
  onTargetVersionChange,
  onBaseVersionChange,
  onDiffToggle,
  onViewModeChange,
  onOpenSearch,
  headerExtra,
  shareAction,
}: TopControlBarProps) {
  const selectableTargets = versions.filter((option) => option.hasSnapshot)
  const canCompare = comparableBaseVersions.length > 0

  return (
    <header className="relative z-30 flex h-[52px] shrink-0 flex-nowrap items-center justify-between gap-2 overflow-hidden border-b border-border bg-card px-3.5">
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <div className="flex shrink-0 items-center gap-2" data-testid="brand">
          <div className="grid size-7 shrink-0 place-items-center rounded-lg bg-zinc-900 text-white shadow-sm dark:bg-gradient-to-br dark:from-indigo-500 dark:to-sky-400">
            <Layers className="size-4" />
          </div>
          <span className="text-[14px] font-bold tracking-tight text-foreground whitespace-nowrap">
            featuremap
          </span>
        </div>
        <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border-strong" />
        <nav aria-label="Project breadcrumb" className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13px] font-medium text-muted-foreground whitespace-nowrap" title={meta.name}>
            {meta.name}
          </span>
          <span className="hidden text-border-strong 2xl:inline">/</span>
          <span className="hidden truncate text-[13px] font-medium text-muted-foreground 2xl:inline">
            {activeGroupLabel}
          </span>
          <span className="text-border-strong">/</span>
          <span className="truncate text-[13px] font-semibold text-foreground whitespace-nowrap">
            {activeFlowLabel}
          </span>
        </nav>
      </div>

      <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
        <Select value={targetVersion} onValueChange={onTargetVersionChange}>
          <SelectTrigger className="h-8 min-w-[96px] gap-1 rounded-lg border-border-strong bg-card px-2 font-mono text-[12px] font-semibold shadow-xs">
            <SelectValue placeholder="Version" />
          </SelectTrigger>
          <SelectContent className="z-50 min-w-[172px] border border-border bg-popover text-popover-foreground shadow-lg">
            {selectableTargets.map((option) => (
              <SelectItem key={option.version} value={option.version}>
                <span className="inline-flex items-center gap-2 font-mono text-xs">
                  <span>v{option.version}</span>
                  {option.isCurrent && (
                    <span className="rounded bg-accent px-1.5 py-0.5 font-sans text-[10px] font-semibold text-accent-foreground">
                      latest
                    </span>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div
          className={cn(
            'inline-flex h-8 shrink-0 flex-nowrap items-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors',
            isDiffEnabled
              ? 'border-indigo-300 bg-card shadow-xs dark:border-indigo-400/40 dark:bg-indigo-500/10'
              : 'border-border bg-muted/70',
          )}
        >
          <Switch
            checked={isDiffEnabled && canCompare}
            onCheckedChange={onDiffToggle}
            disabled={!canCompare}
            ariaLabel="Toggle diff mode"
            className="[&_button]:h-4 [&_button]:w-7 [&_button]:px-0.5 [&_button>div]:size-3"
          />
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-foreground">
            <GitCompareArrows className="size-3.5 text-muted-foreground" />
            Diff
          </span>

          {isDiffEnabled && canCompare && baseVersion && (
            <>
              <Select value={baseVersion} onValueChange={onBaseVersionChange}>
                <SelectTrigger className="h-6 min-w-[74px] gap-1 rounded-md border-border bg-muted/80 px-1.5 font-mono text-[11px] font-medium">
                  <SelectValue placeholder="Base" />
                </SelectTrigger>
                <SelectContent className="z-50 min-w-[140px] border border-border bg-popover text-popover-foreground shadow-lg">
                  {comparableBaseVersions.map((option) => (
                    <SelectItem key={option.version} value={option.version}>
                      <span className="font-mono text-xs">vs v{option.version}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="hidden items-center gap-1.5 border-l border-border pl-1.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums xl:inline-flex">
                <span className="text-emerald-700 dark:text-emerald-300">
                  +{diffSummary.cards.added} Added
                </span>
                <span className="text-border-strong">·</span>
                <span className="text-amber-700 dark:text-amber-300">
                  ~{diffSummary.cards.changed} Changed
                </span>
                <span className="text-border-strong">·</span>
                <span className="text-rose-700 dark:text-rose-300">
                  −{diffSummary.cards.removed} Removed
                </span>
              </div>
            </>
          )}
        </div>

        <Tabs
          value={viewMode}
          onValueChange={(next) => onViewModeChange(next)}
          variant="segment"
        >
          <TabsList className="h-8 rounded-lg border border-border bg-muted/70 p-0.5">
            <TabsTrigger
              value="list"
              className="h-6.5 gap-1 rounded-md px-2 text-xs font-medium"
            >
              <List className="size-3.5" />
              List
            </TabsTrigger>
            <TabsTrigger
              value="canvas"
              className="h-6.5 gap-1 rounded-md px-2 text-xs font-medium"
            >
              <LayoutGrid className="size-3.5" />
              Canvas
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
        {headerExtra}
        {shareAction}
        <button
          type="button"
          onClick={onOpenSearch}
          className="inline-flex h-8 shrink-0 items-center gap-2 rounded-lg border border-border bg-muted/70 px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.96]"
        >
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Search className="size-3.5" />
            <span className="hidden xl:inline">Search…</span>
          </span>
          <kbd className="rounded border border-border-strong bg-card px-1.5 py-px font-mono text-[10px] font-medium text-foreground">
            ⌘K
          </kbd>
        </button>

        <Tooltip content="Toggle light / dark theme" side="bottom">
          <ThemeToggle
            variant="circle"
            start="top-right"
            className="size-8 shrink-0 rounded-lg border border-border bg-muted/70 text-foreground transition-colors hover:bg-muted active:scale-[0.96]"
            iconClassName="size-4"
          />
        </Tooltip>
      </div>
    </header>
  )
}
