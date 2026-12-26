import type { FeatureMapDocument } from '@featuremap/schema/browser'
import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { buildSearchEntries, filterFlowsForView, withRemovedCards } from '../model/filter'
import {
  buildVersionViewModel,
  cardKey,
  getDefaultCompareBaseVersion,
  listComparableBaseVersions,
  listVersionOptions,
} from '../model/versions'
import type { EdgeStyle } from '../model/canvas-layout'
import { ALL_FLOWS, type ViewerLinkState } from '../model/deep-link'
import { ThemeProvider, type ThemeMode } from '../lib/theme'
import { cn } from '../lib/utils'
import { Tooltip, TooltipProvider } from '../ui/tooltip'
import { CopyButton } from '../ui/copy-button'
import { Drawer } from '../ui/drawer'
import { CanvasView } from './CanvasView'
import { DetailDrawer } from './DetailDrawer'
import { ListView } from './ListView'
import { SearchPalette } from './SearchPalette'
import { SidebarNav } from './SidebarNav'
import { TopControlBar, type ViewerMode } from './TopControlBar'
import { ViewModeToggle } from './ViewModeToggle'

export interface FeatureMapViewerProps {
  document: FeatureMapDocument
  defaultView?: ViewerMode
  defaultTheme?: ThemeMode
  defaultDiffEnabled?: boolean
  defaultTargetVersion?: string
  defaultBaseVersion?: string
  defaultFlowId?: string
  defaultSelectedCardId?: string | null
  defaultCommandPaletteOpen?: boolean
  resolveImageUrl?: (path: string) => string
  now?: Date
  headerExtra?: ReactNode
  className?: string
  onLinkStateChange?: (state: ViewerLinkState) => void
  buildShareUrl?: (state: ViewerLinkState) => string
  keyboardShortcuts?: boolean
  edgeStyle?: EdgeStyle
}

interface SelectedCardRef {
  flowId: string
  cardId: string
}

function findCardSelection(
  document: FeatureMapDocument,
  cardId: string | null | undefined,
): SelectedCardRef | null {
  if (!cardId) return null
  for (const flow of document.flows) {
    if (flow.cards.some((card) => card.id === cardId)) {
      return { flowId: flow.id, cardId }
    }
  }
  return null
}

function ViewerShell({
  document,
  defaultView = 'canvas',
  defaultDiffEnabled = false,
  defaultTargetVersion,
  defaultBaseVersion,
  defaultFlowId = ALL_FLOWS,
  defaultSelectedCardId = null,
  defaultCommandPaletteOpen = false,
  resolveImageUrl,
  now,
  headerExtra,
  className,
  onLinkStateChange,
  buildShareUrl,
  keyboardShortcuts = true,
  edgeStyle = 'orthogonal',
}: Omit<FeatureMapViewerProps, 'defaultTheme'>) {
  const effectiveNow = useMemo(() => now ?? new Date(), [now])
  const versionOptions = useMemo(() => listVersionOptions(document), [document])

  const [viewMode, setViewMode] = useState<ViewerMode>(defaultView)
  const [targetVersion, setTargetVersion] = useState<string>(
    defaultTargetVersion ?? document.meta.currentVersion,
  )
  const [baseVersion, setBaseVersion] = useState<string | null>(
    defaultBaseVersion ??
      getDefaultCompareBaseVersion(document, defaultTargetVersion ?? document.meta.currentVersion),
  )
  const [isDiffEnabled, setIsDiffEnabled] = useState<boolean>(defaultDiffEnabled)
  const [selectedFlowId, setSelectedFlowId] = useState<string>(defaultFlowId)
  const [selectedAudience, setSelectedAudience] = useState<string | null>(null)
  const [onlyChanged, setOnlyChanged] = useState<boolean>(false)
  const [selection, setSelection] = useState<SelectedCardRef | null>(() =>
    findCardSelection(document, defaultSelectedCardId),
  )
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(defaultCommandPaletteOpen)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  useEffect(() => {
    const nextTarget = defaultTargetVersion ?? document.meta.currentVersion
    setTargetVersion(nextTarget)
    setBaseVersion(defaultBaseVersion ?? getDefaultCompareBaseVersion(document, nextTarget))
    setSelectedFlowId(defaultFlowId)
    setSelection(findCardSelection(document, defaultSelectedCardId))
    setSelectedAudience(null)
    setOnlyChanged(false)
  }, [document, defaultTargetVersion, defaultBaseVersion, defaultFlowId, defaultSelectedCardId])

  const comparableBaseVersions = useMemo(
    () => listComparableBaseVersions(document, targetVersion),
    [document, targetVersion],
  )

  const viewModel = useMemo(
    () => buildVersionViewModel(document, targetVersion, baseVersion, isDiffEnabled),
    [document, targetVersion, baseVersion, isDiffEnabled],
  )

  const flowFilter = useMemo(
    () => ({
      selectedFlowId,
      selectedAudience,
      onlyChanged: viewModel.isDiffEnabled && onlyChanged,
      cardChangesByKey: viewModel.cardChangesByKey,
    }),
    [viewModel, selectedFlowId, selectedAudience, onlyChanged],
  )
  const visibleFlows = useMemo(
    () => filterFlowsForView(viewModel.targetFlows, flowFilter),
    [viewModel.targetFlows, flowFilter],
  )
  const canvasFlows = useMemo(
    () => filterFlowsForView(withRemovedCards(viewModel.targetFlows, viewModel.removedCardsByFlow), flowFilter),
    [viewModel, flowFilter],
  )

  const searchEntries = useMemo(
    () => buildSearchEntries(document, viewModel),
    [document, viewModel],
  )

  const linkState = useMemo<ViewerLinkState>(
    () => ({
      flowId: selectedFlowId,
      cardId: selection?.cardId ?? null,
      view: viewMode,
      version: viewModel.targetVersion,
      diffBase: viewModel.isDiffEnabled ? viewModel.baseVersion : null,
    }),
    [selectedFlowId, selection, viewMode, viewModel.targetVersion, viewModel.isDiffEnabled, viewModel.baseVersion],
  )

  useEffect(() => {
    onLinkStateChange?.(linkState)
  }, [linkState, onLinkStateChange])

  const shareAction = buildShareUrl ? (
    <Tooltip content="링크 복사 (Copy link)" side="bottom">
      <CopyButton
        value={() => buildShareUrl(linkState)}
        labels={{ copy: '링크 복사 (Copy link)', copied: '링크 복사됨 (Link copied)' }}
        className="h-8 rounded-lg bg-muted/70"
      />
    </Tooltip>
  ) : null

  const handleTargetVersionChange = useCallback(
    (nextVersion: string) => {
      setTargetVersion(nextVersion)
      if (!baseVersion || baseVersion === nextVersion) {
        setBaseVersion(getDefaultCompareBaseVersion(document, nextVersion))
      }
    },
    [baseVersion, document],
  )

  const handleSelectCard = useCallback((flowId: string, cardId: string) => {
    setSelection({ flowId, cardId })
  }, [])

  const handleJumpToCard = useCallback((flowId: string, cardId: string) => {
    setSelectedFlowId(flowId)
    setSelectedAudience(null)
    setOnlyChanged(false)
    setSelection({ flowId, cardId })
  }, [])

  const activeFlow = useMemo(
    () =>
      selectedFlowId === 'all'
        ? null
        : (viewModel.targetFlows.find((flow) => flow.id === selectedFlowId) ?? null),
    [viewModel.targetFlows, selectedFlowId],
  )

  const drawerFlow = useMemo(() => {
    if (!selection) return null
    return (
      viewModel.targetFlows.find((flow) => flow.id === selection.flowId) ??
      viewModel.baseFlows.find((flow) => flow.id === selection.flowId) ??
      null
    )
  }, [selection, viewModel.targetFlows, viewModel.baseFlows])

  const drawerCard = useMemo(() => {
    if (!selection || !drawerFlow) return null
    return drawerFlow.cards.find((card) => card.id === selection.cardId) ?? null
  }, [selection, drawerFlow])

  const drawerKey = selection ? cardKey(selection.flowId, selection.cardId) : null
  const drawerBaseCard = drawerKey ? viewModel.baseCardsByKey.get(drawerKey) : undefined
  const drawerChange = drawerKey ? viewModel.cardChangesByKey.get(drawerKey) : undefined

  const isDrawerOpen = Boolean(selection && drawerFlow && (drawerCard || drawerBaseCard))
  const sidebarProps: ComponentProps<typeof SidebarNav> = {
    meta: document.meta,
    flows: viewModel.targetFlows,
    selectedFlowId,
    selectedAudience,
    onlyChanged,
    isDiffEnabled: viewModel.isDiffEnabled,
    flowChangesById: viewModel.flowChangesById,
    versions: versionOptions,
    targetVersion: viewModel.targetVersion,
    baseVersion: viewModel.baseVersion,
    onSelectFlow: setSelectedFlowId,
    onSelectAudience: setSelectedAudience,
    onToggleOnlyChanged: () => setOnlyChanged((prev) => !prev),
    onSelectVersion: handleTargetVersionChange,
  }

  return (
    <div
      data-featuremap-viewer=""
      className={cn(
        'flex h-full w-full flex-col overflow-hidden bg-background text-foreground',
        className,
      )}
    >
      <TopControlBar
        meta={document.meta}
        activeGroupLabel={activeFlow?.group ?? 'Workspace'}
        activeFlowLabel={activeFlow?.title ?? 'All Flows'}
        versions={versionOptions}
        comparableBaseVersions={comparableBaseVersions}
        targetVersion={viewModel.targetVersion}
        baseVersion={viewModel.baseVersion ?? baseVersion}
        isDiffEnabled={viewModel.isDiffEnabled}
        diffSummary={viewModel.diffSummary}
        onTargetVersionChange={handleTargetVersionChange}
        onBaseVersionChange={setBaseVersion}
        onDiffToggle={setIsDiffEnabled}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenSidebar={() => setIsSidebarOpen(true)}
        headerExtra={headerExtra}
        shareAction={shareAction}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <SidebarNav {...sidebarProps} className="max-md:hidden" />

        <div className="@container relative flex min-w-0 flex-1">
          {viewMode === 'list' ? (
            <ListView
              meta={document.meta}
              flows={visibleFlows}
              selectedAudience={selectedAudience}
              selectedCardId={selection?.cardId ?? null}
              isDiffEnabled={viewModel.isDiffEnabled}
              targetVersion={viewModel.targetVersion}
              baseVersion={viewModel.baseVersion}
              cardChangesByKey={viewModel.cardChangesByKey}
              removedCardsByFlow={viewModel.removedCardsByFlow}
              resolveImageUrl={resolveImageUrl}
              now={effectiveNow}
              onSelectCard={handleSelectCard}
            />
          ) : (
            <CanvasView
              meta={document.meta}
              flows={canvasFlows}
              allFlows={viewModel.targetFlows}
              selectedFlowId={selectedFlowId}
              selectedCardId={selection?.cardId ?? null}
              isDiffEnabled={viewModel.isDiffEnabled}
              diffSummary={viewModel.diffSummary}
              flowChangesById={viewModel.flowChangesById}
              cardChangesByKey={viewModel.cardChangesByKey}
              edgeChangesByKey={viewModel.edgeChangesByKey}
              areShortcutsEnabled={keyboardShortcuts && !isDrawerOpen && !isSearchOpen && !isSidebarOpen}
              edgeStyle={edgeStyle}
              resolveImageUrl={resolveImageUrl}
              onSelectFlow={setSelectedFlowId}
              onSelectCard={handleSelectCard}
            />
          )}
          <ViewModeToggle viewMode={viewMode} onViewModeChange={setViewMode} />
        </div>
      </div>

      <Drawer
        open={isSidebarOpen}
        onOpenChange={setIsSidebarOpen}
        side="left"
        ariaLabel="Sidebar"
        className="w-[calc(240px+env(safe-area-inset-left))] p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
      >
        <SidebarNav {...sidebarProps} className="h-full" />
      </Drawer>

      <DetailDrawer
        open={isDrawerOpen}
        meta={document.meta}
        flow={drawerFlow}
        card={drawerCard}
        baseCard={drawerBaseCard}
        cardChange={drawerChange}
        targetVersion={viewModel.targetVersion}
        baseVersion={viewModel.baseVersion}
        isDiffEnabled={viewModel.isDiffEnabled}
        resolveImageUrl={resolveImageUrl}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setSelection(null)
        }}
      />

      <SearchPalette
        open={isSearchOpen}
        onOpenChange={setIsSearchOpen}
        entries={searchEntries}
        viewMode={viewMode}
        isDiffEnabled={viewModel.isDiffEnabled}
        canCompare={comparableBaseVersions.length > 0}
        onJumpToCard={handleJumpToCard}
        onViewModeChange={setViewMode}
        onDiffToggle={setIsDiffEnabled}
      />
    </div>
  )
}

export function FeatureMapViewer({
  defaultTheme = 'light',
  ...props
}: FeatureMapViewerProps) {
  return (
    <ThemeProvider defaultTheme={defaultTheme}>
      <TooltipProvider>
        <ViewerShell {...props} />
      </TooltipProvider>
    </ThemeProvider>
  )
}
