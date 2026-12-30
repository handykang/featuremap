import { localizeMap, toReaderDocument, type Card, type FeatureMapDocument, type Replay, type ShownChecks } from '@featuremap/schema/browser'
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { buildSearchEntries, filterFlowsForView, filterUseSources, listUseSources, withRemovedParts } from '../model/filter'
import {
  buildVersionViewModel,
  cardKey,
  getDefaultCompareBaseVersion,
  listComparableBaseVersions,
  listVersionOptions,
} from '../model/versions'
import type { EdgeStyle } from '../model/canvas-layout'
import { listProblemCards } from '../model/checks'
import { listImageColumns } from '../model/cover'
import { ALL_FLOWS, resolveUse, type UseRef, type ViewerLinkState } from '../model/deep-link'
import {
  findStop,
  hasEveryCard,
  isStoryFlowId,
  listStoryFlows,
  numbersInStory,
  savedStorySteps,
  sourceCardId,
  stopOf,
  storyFlowId,
  viewModelOfStory,
  withStoryChanges,
  type StoryPlace,
} from '../model/story-flow'
import type { StoryStep } from '../model/storyline'
import { resolveViewerLanguage } from '../model/language'
import type { Language } from '../model/viewer-text'
import { acceptsCanvasShortcut, isStorylineShortcut } from '../model/canvas-shortcuts'
import { ChecksProvider } from '../lib/checks'
import { CoverColumnProvider } from '../lib/cover'
import { useStoryline, type StoryPicking } from '../lib/hooks/use-storyline'
import { useReplaySession, type ReplayControls } from '../lib/hooks/use-replay-session'
import { useChosenTheme } from '../lib/hooks/use-chosen-theme'
import type { ThemeSetting } from '../lib/hooks/use-theme-setting'
import { useLanguage } from '../lib/hooks/use-language'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { LocaleProvider } from '../lib/i18n'
import { FallbackTextsProvider } from '../lib/map-text'
import { ThemeProvider, type ThemeMode } from '../lib/theme'
import { UI_MESSAGES } from '../lib/ui-messages'
import { cn } from '../lib/utils'
import { useViewSettingsControls, ViewSettingsProvider } from '../lib/view-settings'
import { Tooltip, TooltipProvider } from '../ui/tooltip'
import { CopyButton } from '../ui/copy-button'
import { Drawer } from '../ui/drawer'
import { Brand, type BrandLink } from './Brand'
import { CanvasView, type CardRequest } from './CanvasView'
import { CoverColumnSelect } from './CoverColumnSelect'
import { DetailDrawer } from './DetailDrawer'
import { LanguageSelect } from './LanguageSelect'
import { ListView } from './ListView'
import { ReaderShell } from './ReaderShell'
import { SearchPalette } from './SearchPalette'
import { SidebarNav } from './SidebarNav'
import { StoryPreview } from './StoryPreview'
import { StoryTray } from './StoryTray'
import { TopControlBar, type ViewerMode } from './TopControlBar'
import { ViewModeToggle } from './ViewModeToggle'
import { ViewSettingsButton, ViewSettingsPanel } from './ViewSettingsPanel'

export interface FeatureMapViewerProps {
  document: FeatureMapDocument
  checks?: ShownChecks
  defaultView?: ViewerMode
  opensInSavedView?: boolean
  isReader?: boolean
  language?: Language
  theme?: ThemeSetting
  defaultTheme?: ThemeMode
  defaultDiffEnabled?: boolean
  defaultTargetVersion?: string
  defaultBaseVersion?: string
  defaultFlowId?: string
  defaultSelectedCardId?: string | null
  defaultUsedInFlowId?: string
  defaultUseId?: string
  defaultCommandPaletteOpen?: boolean
  defaultStory?: readonly string[]
  defaultStoryOpen?: boolean
  defaultStorylineId?: string
  defaultStorylineStep?: number
  defaultStorylineOpen?: boolean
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
  onLanguageChange?: (language: Language) => void
  keyboardShortcuts?: boolean
  edgeStyle?: EdgeStyle
}

export interface LocalizedShellProps {
  sourceDocument: FeatureMapDocument
  languageChoices: readonly Language[]
  onPickLanguage: (language: Language) => void
}

const ICON_ONLY_ON_PHONE = 'max-md:[&>span:last-child]:hidden'
const NO_STORY: readonly string[] = []
const NO_REMOVED_CARDS: ReadonlyMap<string, Card[]> = new Map()

interface CardSelection extends StoryPlace {
  usedAt?: UseRef | null
}

interface WantedCard {
  cardId: string | null
  step?: number
  flowId?: string
  useId?: string
}

function findCardSelection(document: FeatureMapDocument, { cardId, step, flowId, useId }: WantedCard): CardSelection | null {
  if (!cardId) return null
  for (const flow of document.flows) {
    if (flow.cards.some((card) => card.id === cardId)) {
      return { flowId: flow.id, cardId, step, usedAt: flowId && useId ? { flowId, useId } : null }
    }
  }
  return null
}

function ViewerShell({
  document,
  sourceDocument,
  languageChoices,
  onPickLanguage,
  checks,
  defaultView,
  defaultDiffEnabled = false,
  defaultTargetVersion,
  defaultBaseVersion,
  defaultFlowId = ALL_FLOWS,
  defaultSelectedCardId = null,
  defaultUsedInFlowId,
  defaultUseId,
  defaultCommandPaletteOpen = false,
  defaultStory = NO_STORY,
  defaultStoryOpen = false,
  defaultStorylineId,
  defaultStorylineStep,
  defaultStorylineOpen = false,
  defaultReplayId,
  opensInSavedView = defaultView === undefined && defaultReplayId === undefined,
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
}: Omit<FeatureMapViewerProps, 'isReader' | 'language' | 'onLanguageChange' | 'theme' | 'defaultTheme' | 'logoUrl'> & LocalizedShellProps) {
  const t = useViewerText()
  const language = useLanguage()
  const effectiveNow = useMemo(() => now ?? new Date(), [now])
  const versionOptions = useMemo(() => listVersionOptions(document), [document])

  const { settings, readSaved } = useViewSettingsControls()
  const { openingView } = settings
  const [chosenView, setViewMode] = useState<ViewerMode | null>(opensInSavedView && defaultView !== 'list' ? null : (defaultView ?? 'canvas'))
  const viewMode = chosenView ?? openingView
  useEffect(() => setViewMode((current) => current ?? readSaved().openingView), [readSaved])
  const [targetVersion, setTargetVersion] = useState<string>(
    defaultTargetVersion ?? document.meta.currentVersion,
  )
  const [baseVersion, setBaseVersion] = useState<string | null>(
    defaultBaseVersion ??
      getDefaultCompareBaseVersion(document, defaultTargetVersion ?? document.meta.currentVersion),
  )
  const [isDiffEnabled, setIsDiffEnabled] = useState<boolean>(defaultDiffEnabled)
  const openingFlowId = defaultStorylineId === undefined ? defaultFlowId : storyFlowId(defaultStorylineId)
  const [requestedFlowId, setSelectedFlowId] = useState<string>(openingFlowId)
  const [isSavedPreviewRequested, setSavedPreviewRequested] = useState(defaultStorylineOpen)
  const [selectedAudience, setSelectedAudience] = useState<string | null>(null)
  const [onlyChanged, setOnlyChanged] = useState<boolean>(false)
  const [isProblemFilterOn, setProblemFilterOn] = useState(false)
  const [selection, setSelection] = useState<CardSelection | null>(() =>
    findCardSelection(document, { cardId: defaultSelectedCardId, step: defaultStorylineStep, flowId: defaultUsedInFlowId, useId: defaultUseId }),
  )
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(defaultCommandPaletteOpen)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [isSettingsOpen, setSettingsOpen] = useState(false)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const [columnKey, setColumnKey] = useState<string | null>(defaultColumnKey ?? null)

  useEffect(() => setColumnKey(defaultColumnKey ?? null), [sourceDocument, defaultColumnKey])

  useEffect(() => {
    const nextTarget = defaultTargetVersion ?? sourceDocument.meta.currentVersion
    setTargetVersion(nextTarget)
    setBaseVersion(defaultBaseVersion ?? getDefaultCompareBaseVersion(sourceDocument, nextTarget))
    setSelectedFlowId(openingFlowId)
    setSelection(
      findCardSelection(sourceDocument, { cardId: defaultSelectedCardId, step: defaultStorylineStep, flowId: defaultUsedInFlowId, useId: defaultUseId }),
    )
    setSelectedAudience(null)
    setOnlyChanged(false)
    setProblemFilterOn(false)
  }, [
    sourceDocument,
    defaultTargetVersion,
    defaultBaseVersion,
    openingFlowId,
    defaultSelectedCardId,
    defaultStorylineStep,
    defaultUsedInFlowId,
    defaultUseId,
  ])

  useEffect(() => setSavedPreviewRequested(defaultStorylineOpen), [sourceDocument, defaultStorylineOpen])

  const comparableBaseVersions = useMemo(
    () => listComparableBaseVersions(document, targetVersion),
    [document, targetVersion],
  )

  const viewModel = useMemo(
    () => buildVersionViewModel(document, targetVersion, baseVersion, isDiffEnabled, sourceDocument),
    [document, targetVersion, baseVersion, isDiffEnabled, sourceDocument],
  )

  const savedStories = useMemo(
    () => listStoryFlows(document.stories, viewModel.targetFlows),
    [document.stories, viewModel.targetFlows],
  )
  const storyFlows = useMemo(() => savedStories.map(({ flow }) => flow), [savedStories])
  const flowChangesById = useMemo(() => withStoryChanges(savedStories, viewModel), [savedStories, viewModel])
  const savedStory = savedStories.find(({ flow }) => flow.id === requestedFlowId) ?? null
  const isStoryMissing = savedStory === null && isStoryFlowId(requestedFlowId)
  const selectedFlowId = isStoryMissing ? ALL_FLOWS : requestedFlowId
  const boardModel = useMemo(() => (savedStory ? viewModelOfStory(savedStory, viewModel) : viewModel), [savedStory, viewModel])
  const savedSteps = useMemo(() => (savedStory ? savedStorySteps(savedStory, viewModel) : []), [savedStory, viewModel])
  const isSavedPreviewOpen = isSavedPreviewRequested && savedStory !== null

  const storyline = useStoryline(viewModel, { story: defaultStory, isPreviewOpen: defaultStoryOpen })
  const { steps, isPicking, isPreviewOpen, numberByKey, pick, setPicking, restore } = storyline
  const picking = useMemo<StoryPicking | null>(
    () =>
      isPicking
        ? {
            numberByKey: savedStory ? numbersInStory(savedStory, numberByKey) : numberByKey,
            pick: (cardId, mode) => pick(sourceCardId(cardId), mode),
          }
        : null,
    [isPicking, numberByKey, pick, savedStory],
  )
  const shellRef = useRef<HTMLDivElement>(null)
  const [cardRequest, setCardRequest] = useState<CardRequest | null>(null)
  const defaultStoryKey = JSON.stringify(defaultStory)

  useEffect(() => {
    restore(JSON.parse(defaultStoryKey) as string[], defaultStoryOpen)
    setCardRequest(null)
  }, [sourceDocument, defaultStoryKey, defaultStoryOpen, restore])

  const shownChecks = viewModel.targetVersion === document.meta.currentVersion ? (checks ?? null) : null
  const problemCards = useMemo(() => shownChecks && listProblemCards(shownChecks, viewModel.targetFlows), [shownChecks, viewModel.targetFlows])
  const onlyCardIds = isProblemFilterOn ? problemCards : null
  const titleOf = useCallback(
    (cardId: string) => document.flows.flatMap(({ cards }) => cards).find(({ id }) => id === cardId)?.title ?? cardId,
    [document],
  )

  const isTranslated = sourceDocument !== document
  const titleInMap = useMemo(() => {
    if (!isTranslated) return undefined
    const titles = new Map(sourceDocument.flows.flatMap(({ cards }) => cards.map(({ id, title }) => [id, title] as const)))
    return ({ id, card }: StoryStep) => titles.get(id) ?? card.title
  }, [isTranslated, sourceDocument])

  const allUseSources = useMemo(() => listUseSources(viewModel), [viewModel])
  const flowFilter = useMemo(
    () => ({
      selectedFlowId,
      selectedAudience,
      onlyChanged: viewModel.isDiffEnabled && onlyChanged,
      cardChangesByKey: boardModel.cardChangesByKey,
      onlyCardIds,
      sources: allUseSources,
      useChangesByKey: viewModel.useChangesByKey,
    }),
    [viewModel, boardModel, selectedFlowId, selectedAudience, onlyChanged, onlyCardIds, allUseSources],
  )
  const useSources = useMemo(() => filterUseSources(allUseSources, flowFilter), [allUseSources, flowFilter])
  const visibleFlows = useMemo(
    () => filterFlowsForView(withRemovedParts(boardModel.targetFlows, { ...boardModel, removedCardsByFlow: NO_REMOVED_CARDS }), flowFilter),
    [boardModel, flowFilter],
  )
  const mapFlows = useMemo(() => withRemovedParts(boardModel.targetFlows, boardModel), [boardModel])
  const canvasFlows = useMemo(() => filterFlowsForView(mapFlows, flowFilter), [mapFlows, flowFilter])

  const replays = useMemo(
    () => (document.replays ?? []).filter((replay) => hasEveryCard(viewModel.targetFlows, replay)),
    [document, viewModel.targetFlows],
  )
  const {
    session: replaySession,
    open: openReplay,
    close: closeReplay,
  } = useReplaySession(replays, replays.find(({ id }) => id === defaultReplayId) ?? null, !isPresenting)
  const isReplaying = replaySession !== null && viewMode === 'canvas'
  const hasLostReplayCards = replaySession !== null && !hasEveryCard(canvasFlows, replaySession.replay)
  if (hasLostReplayCards) closeReplay()

  const handleOpenReplay = (replay: Replay) => {
    setSelectedFlowId(ALL_FLOWS)
    setSelectedAudience(null)
    setOnlyChanged(false)
    setProblemFilterOn(false)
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

  const storyStop = savedStory && selection ? findStop(savedStory, selection.cardId, selection.step) : undefined
  const selectedCardId = savedStory ? (storyStop?.id ?? null) : (selection?.cardId ?? null)
  const storylineId = savedStory?.story.id
  const storylineStep = storyStop?.step

  const selectedUse = useMemo(
    () => (savedStory || !selection?.usedAt ? null : resolveUse(allUseSources, selection.cardId, selection.usedAt)),
    [savedStory, selection, allUseSources],
  )

  const linkState = useMemo<ViewerLinkState>(
    () => ({
      flowId: storylineId === undefined ? selectedFlowId : ALL_FLOWS,
      cardId: selection?.cardId ?? null,
      ...(selectedUse ? { usedAt: selectedUse } : {}),
      view: viewMode,
      version: viewModel.targetVersion,
      diffBase: viewModel.isDiffEnabled ? viewModel.baseVersion : null,
      ...(steps.length > 0 ? { story: steps.map(({ id }) => id), isStoryOpen: isPreviewOpen } : {}),
      ...(storylineId !== undefined ? { storylineId } : {}),
      ...(storylineStep !== undefined ? { storylineStep } : {}),
      ...(isSavedPreviewOpen ? { isStorylineOpen: true } : {}),
      ...(replaySession ? { replayId: replaySession.replay.id } : {}),
      ...(columnKey ? { columnKey } : {}),
      ...(languageChoices.length > 0 ? { language } : {}),
    }),
    [
      selectedFlowId,
      selection,
      selectedUse,
      viewMode,
      viewModel.targetVersion,
      viewModel.isDiffEnabled,
      viewModel.baseVersion,
      steps,
      isPreviewOpen,
      storylineId,
      storylineStep,
      isSavedPreviewOpen,
      replaySession,
      columnKey,
      languageChoices,
      language,
    ],
  )

  const hasOwnOpeningView = openingView !== 'canvas'
  const addressState = useMemo<ViewerLinkState>(
    () => (hasOwnOpeningView ? { ...linkState, viewInAddress: 'always' } : linkState),
    [linkState, hasOwnOpeningView],
  )
  useEffect(() => {
    onLinkStateChange?.(addressState)
  }, [addressState, onLinkStateChange])

  const shareAction = buildShareUrl ? (
    <Tooltip content={t('copyLink')} side="bottom">
      <CopyButton
        value={() => buildShareUrl(addressState)}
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

  const handleSelectCard = useCallback((flowId: string, cardId: string, usedAt?: UseRef) => {
    replaySession?.player.pause()
    setSelection(stopOf(savedStory, cardId) ?? { flowId, cardId, usedAt })
  }, [replaySession, savedStory])

  const handleJumpToCard = useCallback((flowId: string, cardId: string) => {
    setSelectedFlowId(flowId)
    setSelectedAudience(null)
    setOnlyChanged(false)
    setProblemFilterOn(false)
    setSelection({ flowId, cardId })
  }, [])

  const handleShowStep = ({ id }: StoryStep) => {
    const shownId = (savedStory && findStop(savedStory, id)?.id) ?? id
    const isShown = canvasFlows.some((flow) => flow.cards.some((card) => card.id === shownId))
    if (!isShown) {
      setSelectedFlowId(ALL_FLOWS)
      setSelectedAudience(null)
      setOnlyChanged(false)
      setProblemFilterOn(false)
    }
    setCardRequest({ cardId: isShown ? shownId : id })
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
  const hasOverlay = isDrawerOpen || isSearchOpen || isSidebarOpen || isSettingsOpen || isPreviewOpen || isSavedPreviewOpen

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
    storyFlows,
    selectedFlowId,
    selectedAudience,
    onlyChanged,
    isDiffEnabled: viewModel.isDiffEnabled,
    flowChangesById,
    versions: versionOptions,
    targetVersion: viewModel.targetVersion,
    baseVersion: viewModel.baseVersion,
    checks:
      shownChecks && problemCards
        ? {
            checks: Object.values(shownChecks).flat(),
            problemCount: problemCards.size,
            onlyProblems: isProblemFilterOn,
            onToggleOnlyProblems: () => setProblemFilterOn((prev) => !prev),
          }
        : null,
    onSelectFlow: setSelectedFlowId,
    onSelectAudience: setSelectedAudience,
    onToggleOnlyChanged: () => setOnlyChanged((prev) => !prev),
    onSelectVersion: handleTargetVersionChange,
  }

  return (
    <CardFaceProvider columnKey={columnKey} checks={shownChecks}>
      <div
        ref={shellRef}
        data-featuremap-viewer=""
        lang={language}
        className={cn(
          'flex h-full w-full flex-col overflow-hidden bg-background text-foreground',
          className,
        )}
      >
        {!isPresenting && (
          <TopControlBar
            meta={document.meta}
            activeGroupLabel={savedStory ? t('storyline') : (activeFlow?.group ?? t('workspace'))}
            activeFlowLabel={savedStory?.story.title ?? activeFlow?.title ?? t('allFlows')}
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
              hasColumnChoice && (
                <CoverColumnSelect
                  columns={selectableColumns}
                  columnKey={columnKey}
                  onChange={setColumnKey}
                  className={cn(languageChoices.length > 0 && ICON_ONLY_ON_PHONE)}
                />
              )
            }
            languageSelect={
              languageChoices.length > 0 && (
                <LanguageSelect languages={languageChoices} language={language} onChange={onPickLanguage} className={ICON_ONLY_ON_PHONE} />
              )
            }
            headerExtra={headerExtra}
            shareAction={shareAction}
            settingsButton={
              <ViewSettingsButton isOpen={isSettingsOpen} buttonRef={settingsButtonRef} onToggle={() => setSettingsOpen((isOpen) => !isOpen)} />
            }
          />
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {!isPresenting && <SidebarNav {...sidebarProps} className="max-md:hidden" />}

          <div className="@container relative flex min-w-0 flex-1">
            {viewMode === 'list' ? (
              <ListView
                meta={document.meta}
                flows={visibleFlows}
                storyFlow={savedStory}
                selectedAudience={selectedAudience}
                selectedCardId={selectedCardId}
                selectedUse={selectedUse}
                isDiffEnabled={viewModel.isDiffEnabled}
                targetVersion={viewModel.targetVersion}
                baseVersion={viewModel.baseVersion}
                cardChangesByKey={boardModel.cardChangesByKey}
                removedCardsByFlow={onlyCardIds ? NO_REMOVED_CARDS : boardModel.removedCardsByFlow}
                useChangesByKey={boardModel.useChangesByKey}
                hostFlows={viewModel.targetFlows}
                useSources={useSources}
                resolveImageUrl={resolveImageUrl}
                now={effectiveNow}
                picking={picking}
                cardRequest={cardRequest}
                onSelectCard={handleSelectCard}
                onOpenFlow={setSelectedFlowId}
              />
            ) : (
              <CanvasView
                meta={document.meta}
                mapName={isPresenting ? null : sourceDocument.meta.name}
                flows={canvasFlows}
                mapFlows={mapFlows}
                resetPlace={replays.length > 0 || savedStory ? 'crowded' : 'roomy'}
                edgeStyle={edgeStyle}
                replaySession={replaySession}
                isPresenting={isPresenting}
                allFlows={viewModel.targetFlows}
                useSources={useSources}
                storyFlows={storyFlows}
                storyFlow={savedStory}
                selectedFlowId={selectedFlowId}
                selectedCardId={selectedCardId}
                selectedUse={selectedUse}
                picking={isReplaying ? null : picking}
                cardRequest={cardRequest}
                isDiffEnabled={viewModel.isDiffEnabled}
                diffSummary={viewModel.diffSummary}
                flowChangesById={flowChangesById}
                cardChangesByKey={boardModel.cardChangesByKey}
                edgeChangesByKey={boardModel.edgeChangesByKey}
                useChangesByKey={boardModel.useChangesByKey}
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
                  titleInMap={titleInMap}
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
                onPreviewStory={savedStory ? () => setSavedPreviewRequested(true) : undefined}
              />
            )}
            {isSettingsOpen && (
              <ViewSettingsPanel
                buttonRef={settingsButtonRef}
                languages={languageChoices}
                language={language}
                defaultLanguage={sourceDocument.meta.lang}
                onPickLanguage={onPickLanguage}
                onClose={() => setSettingsOpen(false)}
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
          titleOf={titleOf}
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

        <StoryPreview
          open={isSavedPreviewOpen}
          meta={document.meta}
          title={savedStory?.story.title}
          steps={savedSteps}
          viewModel={viewModel}
          storyUrl={
            buildShareUrl
              ? buildShareUrl({ ...linkState, cardId: null, story: undefined, isStoryOpen: false, isStorylineOpen: true })
              : null
          }
          resolveImageUrl={resolveImageUrl}
          onOpenChange={setSavedPreviewRequested}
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
    </CardFaceProvider>
  )
}

function CardFaceProvider({ columnKey, checks, children }: { columnKey: string | null; checks: ShownChecks | null; children: ReactNode }) {
  return (
    <ChecksProvider value={checks}>
      <CoverColumnProvider value={columnKey}>{children}</CoverColumnProvider>
    </ChecksProvider>
  )
}

export function FeatureMapViewer({
  isReader = false,
  language,
  theme,
  defaultTheme,
  logoUrl,
  document,
  onLanguageChange,
  ...props
}: FeatureMapViewerProps) {
  const { mode: themeMode, choice: themeChoice } = useChosenTheme({
    fixed: theme ?? (isReader ? (defaultTheme ?? 'system') : undefined),
    opensWith: defaultTheme ?? (props.isPresenting ? 'light' : undefined),
  })
  const sourceDocument = useMemo(() => (isReader ? toReaderDocument(document) : document), [document, isReader])
  const [picked, setPicked] = useState<{ language: Language; insteadOf: Language | undefined } | null>(null)
  const wanted = picked && picked.insteadOf === language ? picked.language : language
  const { language: mapLanguage, choices } = useMemo(() => resolveViewerLanguage(sourceDocument, wanted), [sourceDocument, wanted])
  const localized = useMemo(() => localizeMap(sourceDocument, mapLanguage), [sourceDocument, mapLanguage])
  const fallbackTexts = useMemo(
    () => ({ language: sourceDocument.meta.lang, untranslated: localized.untranslated }),
    [sourceDocument, localized],
  )
  const locale = choices.length > 0 ? mapLanguage : (language ?? mapLanguage)
  const shellProps = {
    ...props,
    document: localized.document,
    sourceDocument,
    languageChoices: choices,
    onPickLanguage: (next: Language) => {
      setPicked({ language: next, insteadOf: language })
      onLanguageChange?.(next)
    },
  }
  return (
    <LocaleProvider locale={locale} messages={UI_MESSAGES[locale]}>
      <ThemeProvider theme={themeMode} onThemeChange={themeChoice?.pick}>
        <ViewSettingsProvider audience={isReader ? 'reader' : props.isPresenting ? 'recording' : 'team'} theme={themeChoice}>
          <TooltipProvider>
            <FallbackTextsProvider value={fallbackTexts}>
              {isReader ? <ReaderShell {...shellProps} logoUrl={logoUrl} /> : <ViewerShell {...shellProps} />}
            </FallbackTextsProvider>
          </TooltipProvider>
        </ViewSettingsProvider>
      </ThemeProvider>
    </LocaleProvider>
  )
}
