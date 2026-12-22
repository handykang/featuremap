import { useMemo } from 'react'
import {
  FileText,
  GitCompareArrows,
  LayoutGrid,
  List,
  Moon,
  Sun,
} from 'lucide-react'
import type { SearchCardEntry } from '../model/filter'
import { useTheme } from '../lib/theme'
import { CommandPalette, type CommandItem } from '../ui/command-palette'
import type { ViewerMode } from './TopControlBar'

export interface SearchPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entries: SearchCardEntry[]
  viewMode: ViewerMode
  isDiffEnabled: boolean
  canCompare: boolean
  onJumpToCard: (flowId: string, cardId: string) => void
  onViewModeChange: (mode: ViewerMode) => void
  onDiffToggle: (checked: boolean) => void
}

const BADGE_CLASSES: Record<'added' | 'changed' | 'removed', string> = {
  added: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  changed: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  removed: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
}

export function SearchPalette({
  open,
  onOpenChange,
  entries,
  viewMode,
  isDiffEnabled,
  canCompare,
  onJumpToCard,
  onViewModeChange,
  onDiffToggle,
}: SearchPaletteProps) {
  const { resolvedTheme, setTheme } = useTheme()

  const items = useMemo<CommandItem[]>(() => {
    const screenItems: CommandItem[] = entries.map((entry) => ({
      id: `card:${entry.key}`,
      label: entry.code ? `${entry.code} · ${entry.title}` : entry.title,
      group: entry.flowGroup ? `${entry.flowGroup} / ${entry.flowTitle}` : entry.flowTitle,
      hint: entry.routes[0],
      keywords: entry.keywords,
      icon: FileText,
      badge: entry.diffType ? (
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase ${BADGE_CLASSES[entry.diffType]}`}
        >
          {entry.diffType}
        </span>
      ) : undefined,
      onSelect: () => onJumpToCard(entry.flowId, entry.cardId),
    }))

    const actionItems: CommandItem[] = [
      {
        id: 'action:view-list',
        label: 'Switch to List View',
        group: 'Actions',
        hint: viewMode === 'list' ? 'active' : undefined,
        keywords: ['list', 'cards', 'editorial'],
        icon: List,
        onSelect: () => onViewModeChange('list'),
      },
      {
        id: 'action:view-canvas',
        label: 'Switch to Canvas View',
        group: 'Actions',
        hint: viewMode === 'canvas' ? 'active' : undefined,
        keywords: ['canvas', 'map', 'graph', 'flow'],
        icon: LayoutGrid,
        onSelect: () => onViewModeChange('canvas'),
      },
      ...(canCompare
        ? [
            {
              id: 'action:toggle-diff',
              label: isDiffEnabled ? 'Disable Diff Mode' : 'Enable Diff Mode',
              group: 'Actions',
              hint: isDiffEnabled ? 'ON' : 'OFF',
              keywords: ['diff', 'compare', 'version'],
              icon: GitCompareArrows,
              onSelect: () => onDiffToggle(!isDiffEnabled),
            },
          ]
        : []),
      {
        id: 'action:toggle-theme',
        label: resolvedTheme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        group: 'Actions',
        keywords: ['theme', 'dark', 'light', 'mode'],
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        onSelect: () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
      },
    ]

    return [...screenItems, ...actionItems]
  }, [
    entries,
    viewMode,
    isDiffEnabled,
    canCompare,
    resolvedTheme,
    onJumpToCard,
    onViewModeChange,
    onDiffToggle,
    setTheme,
  ])

  return (
    <CommandPalette
      open={open}
      onOpenChange={onOpenChange}
      items={items}
      shortcut="k"
      placeholder="Search screen code, title, 5W1H, or route…"
      emptyMessage="No matching screens or actions."
    />
  )
}
