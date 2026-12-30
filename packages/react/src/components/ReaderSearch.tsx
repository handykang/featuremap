import { AppWindow, LayoutGrid, List } from 'lucide-react'
import { useMemo } from 'react'
import { useLangOf } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import type { ReaderPlace } from '../model/reader'
import { CommandPalette, type CommandItem } from '../ui/command-palette'
import type { ViewerMode } from './TopControlBar'

export interface ReaderSearchProps {
  open: boolean
  places: readonly ReaderPlace[]
  viewMode: ViewerMode
  onOpenChange: (open: boolean) => void
  onSelect: (place: ReaderPlace) => void
  onViewModeChange: (mode: ViewerMode) => void
}

export function ReaderSearch({ open, places, viewMode, onOpenChange, onSelect, onViewModeChange }: ReaderSearchProps) {
  const t = useViewerText()
  const langOf = useLangOf()
  const items = useMemo<CommandItem[]>(
    () => [
      ...places.map(({ flow, card }) => ({
        id: `card:${card.id}`,
        label: card.title,
        lang: langOf(card.title),
        group: flow.title,
        groupLang: langOf(flow.title),
        keywords: [card.subtitle, card.conditions?.what, card.conditions?.when, card.conditions?.where].filter((text) => text !== undefined),
        icon: AppWindow,
        onSelect: () => onSelect({ flow, card }),
      })),
      {
        id: 'action:view',
        label: t(viewMode === 'list' ? 'readerShowMap' : 'readerShowList'),
        group: t('actions'),
        icon: viewMode === 'list' ? LayoutGrid : List,
        onSelect: () => onViewModeChange(viewMode === 'list' ? 'canvas' : 'list'),
      },
    ],
    [places, viewMode, onSelect, onViewModeChange, t, langOf],
  )
  return (
    <CommandPalette
      open={open}
      onOpenChange={onOpenChange}
      items={items}
      shortcut="k"
      placeholder={t('readerSearchPlaceholder')}
      emptyMessage={t('readerNoResults')}
    />
  )
}
