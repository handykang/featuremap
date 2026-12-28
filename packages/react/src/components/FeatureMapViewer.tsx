import type { FeatureMapDocument, Flow, Replay } from '@featuremap/schema/browser'
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { buildSearchEntries, filterFlowsForView, withRemovedCards } from '../model/filter'
import {
  buildVersionViewModel,
  cardKey,
  getDefaultCompareBaseVersion,
  listComparableBaseVersions,
  listVersionOptions,
} from '../model/versions'
import type { EdgeStyle } from '../model/canvas-layout'
import { listImageColumns } from '../model/cover'
import { ALL_FLOWS, type ViewerLinkState } from '../model/deep-link'
import type { StoryStep } from '../model/storyline'
import type { Language } from '../model/viewer-text'
import { acceptsCanvasShortcut, isStorylineShortcut } from '../model/canvas-shortcuts'
import { CoverColumnProvider } from '../lib/cover'
import { useStoryline, type StoryPicking } from '../lib/hooks/use-storyline'
import { useReplaySession, type ReplayControls } from '../lib/hooks/use-replay-session'
import { useThemeSetting, type ThemeSetting } from '../lib/hooks/use-theme-setting'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { LocaleProvider, useLocale } from '../lib/i18n'
import { ThemeProvider, type ThemeMode } from '../lib/theme'
import { UI_MESSAGES } from '../lib/ui-messages'
import { cn } from '../lib/utils'
import { Tooltip, TooltipProvider } from '../ui/tooltip'
import { CopyButton } from '../ui/copy-button'
import { Drawer } from '../ui/drawer'
import { Brand, type BrandLink } from './Brand'
import { CanvasView, type CardRequest } from './CanvasView'
import { CoverColumnSelect } from './CoverColumnSelect'
import { DetailDrawer } from './DetailDrawer'
import { ListView } from './ListView'
import { ReaderShell } from './ReaderShell'
import { SearchPalette } from './SearchPalette'
import { SidebarNav } from './SidebarNav'
import { StoryPreview } from './StoryPreview'
import { StoryTray } from './StoryTray'
import { TopControlBar, type ViewerMode } from './TopControlBar'
import { ViewModeToggle } from './ViewModeToggle'

export interface FeatureMapViewerProps {
  document: FeatureMapDocument
  defaultView?: ViewerMode
  isReader?: boolean
  language?: Language
  theme?: ThemeSetting
  defaultTheme?: ThemeMode
  defaultDiffEnabled?: boolean
  defaultTargetVersion?: string
  defaultBaseVersion?: string
  defaultFlowId?: string
  defaultSelectedCardId?: string | null
  defaultCommandPaletteOpen?: boolean
  defaultStory?: readonly string[]
  defaultStoryOpen?: boolean
  defaultReplayId?: string
  defaultColumnKey?: string
  isPresenting?: boolean
  resolveImageUrl?: (path: string) => string
  now?: Date
  brandLink?: BrandLink
  logoUrl?: string
  headerExtra?: ReactNode
  className?: string
  onLinkStateChange?: (state: ViewerLinkState) => void
  buildShareUrl?: (state: ViewerLinkState) => string
  onReplayReady?: (controls: ReplayControls) => void
  keyboardShortcuts?: boolean
  edgeStyle?: EdgeStyle
}

const NO_STORY: readonly string[] = []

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

function hasEveryCard(flows: readonly Flow[], { steps }: Replay): boolean {
  const cardIds = new Set(flows.flatMap(({ cards }) => cards.map(({ id }) => id)))
  return steps.every(({ card }) => cardIds.has(card))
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
  defaultStory = NO_STORY,
  defaultStoryOpen = false,
  defaultReplayId,
  defaultColumnKey,
  isPresenting = false,
  resolveImageUrl,
  now,
  brandLink,
  headerExtra,
  className,
  onLinkStateChange,
  buildShareUrl,
  onReplayReady,
  keyboardShortcuts = true,
  edgeStyle = 'orthogonal',
}: Omit<FeatureMapViewerProps, 'isReader' | 'language' | 'theme' | 'defaultTheme' | 'logoUrl'>) {
  const t = useViewerText()
  const { locale } = useLocale()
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
  const [columnKey, setColumnKey] = useState<string | null>(defaultColumnKey ?? null)

  useEffect(() => setColumnKey(defaultColumnKey ?? null), [document, defaultColumnKey])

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

  const storyline = useStoryline(viewModel, { story: defaultStory, isPreviewOpen: defaultStoryOpen })
  const { steps, isPicking, isPreviewOpen, numberByKey, pick, setPicking, restore } = storyline
  const picking = useMemo<StoryPicking | null>(
    () => (isPicking ? { numberByKey, pick } : null),
    [isPicking, numberByKey, pick],
  )
  const shellRef = useRef<HTMLDivElement>(null)
  const [cardRequest, setCardRequest] = useState<CardRequest | null>(null)
  const defaultStoryKey = JSON.stringify(defaultStory)

  useEffect(() => {
    restore(JSON.parse(defaultStoryKey) as string[], defaultStoryOpen)
    setCardRequest(null)
  }, [document, defaultStoryKey, defaultStoryOpen, restore])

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

  const replays = useMemo(
    () => (document.replays ?? []).filter((replay) => hasEveryCard(viewModel.targetFlows, replay)),
    [document, viewModel.targetFlows],
  )
  const {
    session: replaySession,
    open: openReplay,
    close: closeReplay,
  } = useReplaySession(replays.find(({ id }) => id === defaultReplayId) ?? null, !isPresenting)
  const isReplaying = replaySession !== null && viewMode === 'canvas'
  const hasLostReplayCards = replaySession !== null && !hasEveryCard(canvasFlows, replaySession.replay)
  if (hasLostReplayCards) closeReplay()

  const handleOpenReplay = (replay: Replay) => {
    setSelectedFlowId(ALL_FLOWS)
    setSelectedAudience(null)
    setOnlyChanged(false)
    setViewMode('canvas')
    openReplay(replay)
  }

  const imageColumns = useMemo(
    () => listImageColumns(viewModel.targetFlows.flatMap(({ cards }) => cards), document.meta),
    [viewModel.targetFlows, document.meta],
  )
  const hasColumnChoice = imageColumns.length > 1 || columnKey !== null
  const selectableColumns = document.meta.columns.filter((column) => imageColumns.includes(column) || column.key === columnKey)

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
      ...(steps.length > 0 ? { story: steps.map(({ id }) => id), isStoryOpen: isPreviewOpen } : {}),
      ...(replaySession ? { replayId: replaySession.replay.id } : {}),
      ...(columnKey ? { columnKey } : {}),
    }),
    [
      selectedFlowId,
      selection,
      viewMode,
      viewModel.targetVersion,
      viewModel.isDiffEnabled,
      viewModel.baseVersion,
      steps,
      isPreviewOpen,
      replaySession,
      columnKey,
    ],
  )

  useEffect(() => {
    onLinkStateChange?.(linkState)
  }, [linkState, onLinkStateChange])

  const shareAction = buildShareUrl ? (
    <Tooltip content={t('copyLink')} side="bottom">
      <CopyButton
        value={() => buildShareUrl(linkState)}
        labels={{ copy: t('copyLink'), copied: t('linkCopied') }}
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
    replaySession?.player.pause()
    setSelection({ flowId, cardId })
  }, [replaySession])

  const handleJumpToCard = useCallback((flowId: string, cardId: string) => {
    setSelectedFlowId(flowId)
    setSelectedAudience(null)
    setOnlyChanged(false)
    setSelection({ flowId, cardId })
  }, [])

  const handleShowStep = ({ id, key }: StoryStep) => {
    const isShown = canvasFlows.some((flow) => flow.cards.some((card) => cardKey(flow.id, card.id) === key))
    if (!isShown) {
      setSelectedFlowId(ALL_FLOWS)
      setSelectedAudience(null)
      setOnlyChanged(false)
    }
    setCardRequest({ cardId: id })
  }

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
  const hasOverlay = isDrawerOpen || isSearchOpen || isSidebarOpen || isPreviewOpen

  useEffect(() => {
    if (!keyboardShortcuts || hasOverlay || isReplaying) return
    const handleKeyDown = (event: KeyboardEvent) => {
      const shell = shellRef.current
      if (!shell || !isStorylineShortcut(event) || !acceptsCanvasShortcut(event.target, shell)) return
      event.preventDefault()
      setPicking(!isPicking)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [keyboardShortcuts, hasOverlay, isReplaying, isPicking, setPicking])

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
    <CoverColumnProvider value={columnKey}>
      <div
        ref={shellRef}
        data-featuremap-viewer=""
        lang={locale}
        className={cn(
          'flex h-full w-full flex-col overflow-hidden bg-background text-foreground',
          className,
        )}
      >
        {!isPresenting && (
          <TopControlBar
            meta={document.meta}
            activeGroupLabel={activeFlow?.group ?? t('workspace')}
            activeFlowLabel={activeFlow?.title ?? t('allFlows')}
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
            brandLink={brandLink}
            coverSelect={
              viewMode === 'canvas' &&
              hasColumnChoice && <CoverColumnSelect columns={selectableColumns} columnKey={columnKey} onChange={setColumnKey} />
            }
            headerExtra={headerExtra}
            shareAction={shareAction}
          />
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {!isPresenting && <SidebarNav {...sidebarProps} className="max-md:hidden" />}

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
                picking={picking}
                cardRequest={cardRequest}
                onSelectCard={handleSelectCard}
              />
            ) : (
              <CanvasView
                meta={document.meta}
                flows={canvasFlows}
                edgeStyle={edgeStyle}
                replaySession={replaySession}
                isPresenting={isPresenting}
                allFlows={viewModel.targetFlows}
                selectedFlowId={selectedFlowId}
                selectedCardId={selection?.cardId ?? null}
                picking={isReplaying ? null : picking}
                cardRequest={cardRequest}
                isDiffEnabled={viewModel.isDiffEnabled}
                diffSummary={viewModel.diffSummary}
                flowChangesById={viewModel.flowChangesById}
                cardChangesByKey={viewModel.cardChangesByKey}
                edgeChangesByKey={viewModel.edgeChangesByKey}
                areShortcutsEnabled={keyboardShortcuts && !hasOverlay}
                resolveImageUrl={resolveImageUrl}
                onSelectFlow={setSelectedFlowId}
                onSelectCard={handleSelectCard}
                onCloseReplay={closeReplay}
                onReplayReady={onReplayReady}
              />
            )}
            {isPicking && !isReplaying && (
              <div
                className={cn(
                  'pointer-events-none absolute inset-x-4 z-20 flex justify-center @min-[900px]:inset-x-[232px]',
                  viewMode === 'canvas'
                    ? 'bottom-[120px] @min-[900px]:bottom-[68px]'
                    : 'bottom-[68px] @min-[900px]:bottom-4',
                )}
              >
                <StoryTray
                  meta={document.meta}
                  storyline={storyline}
                  resolveImageUrl={resolveImageUrl}
                  onShowStep={handleShowStep}
                />
              </div>
            )}
            {!isReplaying && (
              <ViewModeToggle
                viewMode={viewMode}
                storyCount={steps.length}
                isPicking={isPicking}
                onViewModeChange={setViewMode}
                onTogglePicking={() => setPicking(!isPicking)}
                replays={replays}
                onOpenReplay={handleOpenReplay}
              />
            )}
          </div>
        </div>

        <Drawer
          open={isSidebarOpen}
          onOpenChange={setIsSidebarOpen}
          side="left"
          ariaLabel={t('sidebar')}
          className="w-[calc(240px+env(safe-area-inset-left))] p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
        >
          <div className="flex h-full flex-col">
            {brandLink && (
              <div className="border-b border-border bg-card px-3 py-1.5">
                <Brand link={brandLink} className="m-0 p-2" />
              </div>
            )}
            <SidebarNav {...sidebarProps} className="min-h-0 flex-1" />
          </div>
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
          isInStory={drawerKey !== null && numberByKey.has(drawerKey)}
          resolveImageUrl={resolveImageUrl}
          onToggleStory={() => {
            if (!selection) return
            setPicking(true)
            pick(selection.cardId, 'one')
          }}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setSelection(null)
          }}
        />

        <StoryPreview
          open={isPreviewOpen}
          meta={document.meta}
          steps={steps}
          viewModel={viewModel}
          storyUrl={buildShareUrl ? buildShareUrl({ ...linkState, cardId: null, isStoryOpen: true }) : null}
          resolveImageUrl={resolveImageUrl}
          onOpenChange={storyline.setPreviewOpen}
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
    </CoverColumnProvider>
  )
}

export function FeatureMapViewer({
  isReader = false,
  language,
  theme,
  defaultTheme,
  logoUrl,
  ...props
}: FeatureMapViewerProps) {
  const fixedTheme = useThemeSetting(theme ?? (isReader ? (defaultTheme ?? 'system') : undefined))
  const locale = language ?? props.document.meta.lang
  return (
    <LocaleProvider locale={locale} messages={UI_MESSAGES[locale]}>
      <ThemeProvider defaultTheme={defaultTheme} theme={fixedTheme}>
        <TooltipProvider>
          {isReader ? <ReaderShell {...props} logoUrl={logoUrl} /> : <ViewerShell {...props} />}
        </TooltipProvider>
      </ThemeProvider>
    </LocaleProvider>
  )
}
