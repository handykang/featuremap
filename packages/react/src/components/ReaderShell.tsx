import type { DiffSummary, Replay } from '@featuremap/schema/browser'
import { Layers } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReplaySession } from '../lib/hooks/use-replay-session'
import { useLanguage } from '../lib/hooks/use-language'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { isPhoneScreen } from '../lib/phone'
import { ReaderProvider } from '../lib/reader'
import { cn } from '../lib/utils'
import { ALL_FLOWS, resolveUse, type UseRef, type ViewerLinkState } from '../model/deep-link'
import { listNextPlaces, listReaderPlaces, openReader, type ReaderPlace } from '../model/reader'
import { listStoryFlows, stopOf, withoutUnmappedLinks } from '../model/story-flow'
import { CanvasView } from './CanvasView'
import type { FeatureMapViewerProps, LocalizedShellProps } from './FeatureMapViewer'
import { LanguageSelect } from './LanguageSelect'
import { ReaderBar } from './ReaderBar'
import { ReaderCard, READER_CARD_WIDTH } from './ReaderCard'
import { ReaderFlowMenu } from './ReaderFlowMenu'
import { ReaderList } from './ReaderList'
import { ReaderSearch } from './ReaderSearch'
import type { ViewerMode } from './TopControlBar'
import { ReplayMenu, ViewTabs, VIEW_TOGGLE_PLACE } from './ViewModeToggle'
import { ViewSettingsButton, ViewSettingsPanel } from './ViewSettingsPanel'

const HOME_PAGE = 'https://featuremap.handykang.com/'
const NO_CHANGES: ReadonlyMap<string, never> = new Map<string, never>()
const NO_COUNTS = { added: 0, removed: 0, changed: 0 }
const NO_DIFF: DiffSummary = { flows: NO_COUNTS, cards: NO_COUNTS, edges: NO_COUNTS }

export type ReaderShellProps = Pick<
  FeatureMapViewerProps,
  | 'document'
  | 'defaultView'
  | 'defaultFlowId'
  | 'defaultSelectedCardId'
  | 'defaultUsedInFlowId'
  | 'defaultUseId'
  | 'defaultStorylineId'
  | 'defaultStorylineStep'
  | 'defaultReplayId'
  | 'defaultCommandPaletteOpen'
  | 'resolveImageUrl'
  | 'brandLink'
  | 'logoUrl'
  | 'headerExtra'
  | 'className'
  | 'onLinkStateChange'
  | 'keyboardShortcuts'
  | 'edgeStyle'
> &
  Pick<LocalizedShellProps, 'sourceDocument' | 'languageChoices' | 'onPickLanguage'>

export function ReaderShell({
  document,
  sourceDocument,
  languageChoices,
  onPickLanguage,
  defaultView = 'canvas',
  defaultFlowId = ALL_FLOWS,
  defaultSelectedCardId = null,
  defaultUsedInFlowId,
  defaultUseId,
  defaultStorylineId,
  defaultStorylineStep,
  defaultReplayId,
  defaultCommandPaletteOpen = false,
  resolveImageUrl,
  brandLink,
  logoUrl,
  headerExtra,
  className,
  onLinkStateChange,
  keyboardShortcuts = true,
  edgeStyle = 'orthogonal',
}: ReaderShellProps) {
  const language = useLanguage()
  const { meta, flows, replays = [], stories } = document
  const mapPlaces = useMemo(() => listReaderPlaces(flows), [flows])
  const savedStories = useMemo(() => listStoryFlows(stories, flows), [stories, flows])
  const storyFlows = useMemo(() => savedStories.map(({ flow }) => flow), [savedStories])
  const [viewMode, setViewMode] = useState<ViewerMode>(defaultView)
  const [isSearchOpen, setIsSearchOpen] = useState(defaultCommandPaletteOpen)
  const [isSettingsOpen, setSettingsOpen] = useState(false)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const defaultReplay = replays.find(({ id }) => id === defaultReplayId) ?? null
  const { session, open: openReplay, close: closeReplay } = useReplaySession(replays, defaultReplay, true)
  const [usedAt, setUsedAt] = useState(() => resolveUse(flows, defaultSelectedCardId, { flowId: defaultUsedInFlowId, useId: defaultUseId }))
  const [opening] = useState(() =>
    openReader({
      flows,
      savedStories,
      flowId: defaultFlowId,
      cardId: defaultSelectedCardId,
      usedAt,
      storylineId: defaultStorylineId,
      storylineStep: defaultStorylineStep,
      isReplaying: defaultReplay !== null,
    }),
  )
  const [selectedCardId, setSelectedCardId] = useState(opening.cardId)
  const [requestedFlowId, setRequestedFlowId] = useState(opening.flowId)

  const [viewAfterReplay, setViewAfterReplay] = useState<ViewerMode>(() => (defaultReplay && isPhoneScreen() ? 'list' : 'canvas'))

  const savedStory = savedStories.find(({ flow }) => flow.id === requestedFlowId) ?? null
  const selectedFlow = savedStory?.flow ?? flows.find(({ id }) => id === requestedFlowId)
  const places = useMemo(() => (savedStory ? listReaderPlaces([withoutUnmappedLinks(savedStory)]) : mapPlaces), [savedStory, mapPlaces])
  const flowId = selectedFlow?.id ?? ALL_FLOWS
  const shownFlows = useMemo(() => (selectedFlow ? [selectedFlow] : flows), [selectedFlow, flows])
  const position = places.findIndex(({ card }) => card.id === selectedCardId)
  const place = places[position] ?? null
  const isReplaying = session !== null && viewMode === 'canvas'

  const show = useCallback(
    ({ flow, card, usedAt = null }: ReaderPlace & { usedAt?: UseRef | null }) => {
      session?.player.pause()
      setRequestedFlowId((current) => (current === flow.id || current === usedAt?.flowId ? current : ALL_FLOWS))
      setSelectedCardId(card.id)
      setUsedAt(usedAt)
    },
    [session],
  )
  const selectFlow = (flowId: string) => {
    closeReplay()
    setRequestedFlowId(flowId)
  }
  const selectOnMap = useCallback(
    (_: string, cardId: string, usedAt?: UseRef) => {
      session?.player.pause()
      setSelectedCardId(cardId)
      setUsedAt(usedAt ?? null)
    },
    [session],
  )
  const step = useCallback(
    (direction: 1 | -1) => {
      const next = places[position + direction]
      if (next) show(next)
    },
    [places, position, show],
  )
  const play = (replay: Replay) => {
    if (!isReplaying) setViewAfterReplay(viewMode)
    setSelectedCardId(null)
    setRequestedFlowId(ALL_FLOWS)
    setViewMode('canvas')
    openReplay(replay)
  }
  const leaveReplay = () => {
    closeReplay()
    setViewMode(viewAfterReplay)
  }
  const start = () => {
    if (savedStory && places[0]) show(places[0])
    else if (replays[0]) play(replays[0])
    else if (places[0]) show(places[0])
  }

  const storyStop = place ? stopOf(savedStory, place.card.id) : undefined
  const cardId = storyStop?.cardId ?? place?.card.id ?? null
  const shownUse = cardId !== null && !savedStory ? usedAt : null
  const storylineId = savedStory?.story.id
  const storylineStep = storyStop?.step

  const linkState = useMemo<ViewerLinkState>(
    () => ({
      flowId: storylineId === undefined ? flowId : ALL_FLOWS,
      cardId,
      ...(shownUse ? { usedAt: shownUse } : {}),
      view: viewMode,
      version: meta.currentVersion,
      diffBase: null,
      ...(storylineId !== undefined ? { storylineId } : {}),
      ...(storylineStep !== undefined ? { storylineStep } : {}),
      ...(session ? { replayId: session.replay.id } : {}),
      ...(languageChoices.length > 0 ? { language } : {}),
    }),
    [language, languageChoices, flowId, cardId, shownUse, storylineId, storylineStep, viewMode, meta.currentVersion, session],
  )
  useEffect(() => {
    onLinkStateChange?.(linkState)
  }, [linkState, onLinkStateChange])

  return (
    <ReaderProvider value={true}>
      <div
        data-featuremap-viewer=""
        data-reader=""
        lang={language}
        className={cn('flex h-full w-full flex-col overflow-hidden bg-background text-foreground', className)}
      >
        <ReaderBar
          name={meta.name}
          brandLink={brandLink}
          logoUrl={logoUrl}
          languageSelect={
            languageChoices.length > 0 && (
              <LanguageSelect
                languages={languageChoices}
                language={language}
                onChange={onPickLanguage}
                className="h-9 pointer-coarse:h-10"
              />
            )
          }
          headerExtra={headerExtra}
          settingsButton={
            <ViewSettingsButton
              isOpen={isSettingsOpen}
              buttonRef={settingsButtonRef}
              onToggle={() => setSettingsOpen((isOpen) => !isOpen)}
              className={cn('size-9 rounded-xl pointer-coarse:size-10', !isSettingsOpen && 'border-transparent bg-transparent text-secondary-foreground')}
            />
          }
          onStart={start}
          onOpenSearch={() => setIsSearchOpen(true)}
        />
        <div className="@container relative flex min-h-0 min-w-0 flex-1">
          {viewMode === 'list' ? (
            <ReaderList
              key={flowId}
              meta={meta}
              flows={shownFlows}
              allFlows={flows}
              storyFlow={savedStory}
              flowMenu={
                (storyFlows.length > 0 || flows.some(({ uses = [] }) => uses.length > 0)) && (
                  <ReaderFlowMenu
                    meta={meta}
                    flows={flows}
                    storyFlows={storyFlows}
                    selectedFlowId={flowId}
                    resolveImageUrl={resolveImageUrl}
                    onSelectFlow={selectFlow}
                  />
                )
              }
              resolveImageUrl={resolveImageUrl}
              onSelect={show}
              onSelectReused={selectOnMap}
              onOpenFlow={selectFlow}
            />
          ) : (
            <CanvasView
              meta={meta}
              mapName={sourceDocument.meta.name}
              flows={shownFlows}
              allFlows={flows}
              resetPlace="raised"
              storyFlows={storyFlows}
              storyFlow={savedStory}
              selectedFlowId={flowId}
              selectedCardId={place?.card.id ?? null}
              selectedUse={shownUse}
              coveredWidth={place ? READER_CARD_WIDTH : 0}
              isDiffEnabled={false}
              diffSummary={NO_DIFF}
              flowChangesById={NO_CHANGES}
              cardChangesByKey={NO_CHANGES}
              edgeChangesByKey={NO_CHANGES}
              areShortcutsEnabled={keyboardShortcuts && !place && !isSearchOpen && !isSettingsOpen}
              edgeStyle={edgeStyle}
              replaySession={session}
              resolveImageUrl={resolveImageUrl}
              onSelectFlow={selectFlow}
              onSelectCard={selectOnMap}
              onCloseReplay={leaveReplay}
            />
          )}
          {!isReplaying && (
            <>
              <div className={cn(VIEW_TOGGLE_PLACE.base, VIEW_TOGGLE_PLACE[viewMode])}>
                <ViewTabs viewMode={viewMode} onViewModeChange={setViewMode} canvasLabel="readerMap" />
                {replays.length > 1 && <ReplayMenu replays={replays} onOpenReplay={play} />}
              </div>
              <MadeWith isRaised={viewMode === 'canvas'} />
            </>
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
        <ReaderCard
          meta={meta}
          place={place}
          position={position}
          total={places.length}
          nextPlaces={place ? listNextPlaces(places, place, shownUse) : []}
          resolveImageUrl={resolveImageUrl}
          onShow={show}
          onStep={step}
          onClose={() => setSelectedCardId(null)}
        />
        <ReaderSearch
          open={isSearchOpen}
          places={mapPlaces}
          viewMode={viewMode}
          onOpenChange={setIsSearchOpen}
          onSelect={show}
          onViewModeChange={setViewMode}
        />
      </div>
    </ReaderProvider>
  )
}

function MadeWith({ isRaised }: { isRaised: boolean }) {
  const t = useViewerText()
  return (
    <a
      href={HOME_PAGE}
      target="_blank"
      rel="noopener"
      aria-label={t('readerMadeWith')}
      title={t('readerMadeWith')}
      className={cn(
        'absolute right-4 z-20 inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[11.5px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
        isRaised ? 'bottom-[72px] @min-[900px]:bottom-4' : 'bottom-4 bg-background/80 backdrop-blur-sm',
      )}
    >
      <Layers className="size-3.5" />
      featuremap
    </a>
  )
}
