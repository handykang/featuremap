import type { DiffSummary, Meta } from '@featuremap/schema/browser'
import type { ReactNode } from 'react'
import { GitCompareArrows, Menu, Search } from 'lucide-react'
import type { VersionOption } from '../model/versions'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { Switch } from '../ui/switch'
import { ThemeToggle } from '../ui/theme-toggle'
import { Tooltip } from '../ui/tooltip'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useTheme } from '../lib/theme'
import { cn } from '../lib/utils'
import { Brand, type BrandLink } from './Brand'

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
  onTargetVersionChange: (version: string) => void
  onBaseVersionChange: (version: string) => void
  onDiffToggle: (checked: boolean) => void
  onOpenSearch: () => void
  onOpenSidebar: () => void
  brandLink?: BrandLink
  coverSelect?: ReactNode
  languageSelect?: ReactNode
  headerExtra?: ReactNode
  shareAction?: ReactNode
  settingsButton?: ReactNode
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
  onTargetVersionChange,
  onBaseVersionChange,
  onDiffToggle,
  onOpenSearch,
  onOpenSidebar,
  brandLink,
  coverSelect,
  languageSelect,
  headerExtra,
  shareAction,
  settingsButton,
}: TopControlBarProps) {
  const t = useViewerText()
  const { isFixed: isThemeFixed } = useTheme()
  const selectableTargets = versions.filter((option) => option.hasSnapshot)
  const canCompare = comparableBaseVersions.length > 0

  return (
    <header className="relative z-30 flex h-[52px] shrink-0 flex-nowrap items-center justify-between gap-2 overflow-hidden border-b border-border bg-card px-3.5 max-md:gap-1 max-md:px-2.5">
      <button
        type="button"
        aria-label={t('openSidebar')}
        onClick={onOpenSidebar}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/70 text-foreground transition-colors hover:bg-muted active:scale-[0.96] md:hidden"
      >
        <Menu className="size-4" />
      </button>
      <div className="hidden min-w-0 items-center gap-2 md:flex">
        <Brand link={brandLink} />
        <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border-strong" />
        <nav aria-label={t('breadcrumb')} className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13px] font-medium text-muted-foreground whitespace-nowrap" title={meta.name}>
            <MapText>{meta.name}</MapText>
          </span>
          <span className="hidden text-border-strong 2xl:inline">/</span>
          <span className="hidden truncate text-[13px] font-medium text-muted-foreground 2xl:inline">
            <MapText>{activeGroupLabel}</MapText>
          </span>
          <span className="text-border-strong">/</span>
          <span className="truncate text-[13px] font-semibold text-foreground whitespace-nowrap">
            <MapText>{activeFlowLabel}</MapText>
          </span>
        </nav>
      </div>

      <div className="flex min-w-0 flex-nowrap items-center gap-1.5 max-md:h-full max-md:flex-1 max-md:gap-1 max-md:scrollbar-hide max-md:overflow-x-auto max-md:[&>*]:shrink-0 md:shrink-0">
        <Select value={targetVersion} onValueChange={onTargetVersionChange}>
          <SelectTrigger className="h-8 min-w-[96px] gap-1 max-md:min-w-[68px] max-md:gap-0.5 max-md:px-1.5 rounded-lg border-border-strong bg-card px-2 font-mono text-[12px] font-semibold shadow-xs">
            <SelectValue placeholder={t('version')} />
          </SelectTrigger>
          <SelectContent className="z-50 min-w-[172px] border border-border bg-popover text-popover-foreground shadow-lg">
            {selectableTargets.map((option) => (
              <SelectItem key={option.version} value={option.version}>
                <span className="inline-flex items-center gap-2 font-mono text-xs">
                  <span>v{option.version}</span>
                  {option.isCurrent && (
                    <span className="rounded bg-accent px-1.5 py-0.5 font-sans text-[10px] font-semibold text-accent-foreground">
                      {t('latest')}
                    </span>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div
          className={cn(
            'inline-flex h-8 shrink-0 flex-nowrap items-center gap-1.5 rounded-lg border px-2 text-xs max-md:gap-1 max-md:px-1.5 font-medium transition-colors',
            isDiffEnabled
              ? 'border-indigo-300 bg-card shadow-xs dark:border-indigo-400/40 dark:bg-indigo-500/10'
              : 'border-border bg-muted/70',
          )}
        >
          <Switch
            checked={isDiffEnabled && canCompare}
            onCheckedChange={onDiffToggle}
            disabled={!canCompare}
            ariaLabel={t('toggleDiff')}
            className="[&_button]:h-4 [&_button]:w-7 [&_button]:px-0.5 [&_button>div]:size-3"
          />
          <span
            className={cn(
              'inline-flex items-center gap-1 whitespace-nowrap text-foreground',
              isDiffEnabled && canCompare && 'max-md:hidden',
            )}
          >
            <GitCompareArrows className="size-3.5 text-muted-foreground" />
            <span className="max-md:hidden">{t('diff')}</span>
          </span>

          {isDiffEnabled && canCompare && baseVersion && (
            <>
              <Select value={baseVersion} onValueChange={onBaseVersionChange}>
                <SelectTrigger className="h-6 min-w-[74px] gap-1 max-md:min-w-[60px] max-md:gap-0.5 max-md:px-1 rounded-md border-border bg-muted/80 px-1.5 font-mono text-[11px] font-medium">
                  <SelectValue placeholder={t('base')} />
                </SelectTrigger>
                <SelectContent className="z-50 min-w-[140px] border border-border bg-popover text-popover-foreground shadow-lg">
                  {comparableBaseVersions.map((option) => (
                    <SelectItem key={option.version} value={option.version}>
                      <span className="font-mono text-xs">{t('againstVersion', { version: option.version })}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="hidden items-center gap-1.5 border-l border-border pl-1.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums xl:inline-flex">
                <span className="text-emerald-700 dark:text-emerald-300">
                  +{diffSummary.cards.added} {t('added')}
                </span>
                <span className="text-border-strong">·</span>
                <span className="text-amber-700 dark:text-amber-300">
                  ~{diffSummary.cards.changed} {t('changed')}
                </span>
                <span className="text-border-strong">·</span>
                <span className="text-rose-700 dark:text-rose-300">
                  −{diffSummary.cards.removed} {t('removed')}
                </span>
              </div>
            </>
          )}
        </div>
        {coverSelect}
      </div>

      <div className="flex shrink-0 flex-nowrap items-center gap-1.5 max-md:gap-1">
        {languageSelect}
        {headerExtra}
        {shareAction}
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label={t('search')}
          className="inline-flex h-8 shrink-0 items-center gap-2 rounded-lg border border-border bg-muted/70 px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.96]"
        >
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Search className="size-3.5" />
            <span className="hidden xl:inline">{t('searchHint')}</span>
          </span>
          <kbd className="hidden rounded border border-border-strong bg-card px-1.5 py-px font-mono text-[10px] font-medium text-foreground md:inline">
            ⌘K
          </kbd>
        </button>

        {!isThemeFixed && (
          <Tooltip content={t('toggleTheme')} side="bottom">
            <ThemeToggle
              variant="circle"
              start="top-right"
              className="size-8 shrink-0 rounded-lg border border-border bg-muted/70 text-foreground transition-colors hover:bg-muted active:scale-[0.96]"
              iconClassName="size-4"
            />
          </Tooltip>
        )}
        {settingsButton}
      </div>
    </header>
  )
}
