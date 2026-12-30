import type { Meta } from '@featuremap/schema/browser'
import { Copy, Download, FileText, X } from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { DELIVERY_TEXT, copyPngOrSave, copyTextOrSave, isImageOpenToEveryone, savePng, type Delivery } from '../lib/deliver'
import { useStoryCanvas, type StoryCanvasInput } from '../lib/hooks/use-story-canvas'
import { canvasToPng } from '../lib/story-image'
import type { ChosenAreas } from '../lib/hooks/use-story-film'
import { useCoverChoice } from '../lib/cover'
import { useTheme } from '../lib/theme'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { pickCover } from '../model/cover'
import { isPublicUrl } from '../model/public-url'
import type { ViewerTextKey } from '../model/viewer-text'
import { formatStoryMarkdown } from '../model/story-markdown'
import {
  buildStoryPanels,
  listStoryColumns,
  storyEdges,
  storyVersionLabel,
  type StoryPanel,
  type StoryStep,
} from '../model/storyline'
import type { VersionViewModel } from '../model/versions'
import { Drawer } from '../ui/drawer'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { resolveFrame } from './ScreenSurfacePreview'
import { ExportButton, Option } from './StoryControls'

const StoryFilm = lazy(() => import('./StoryFilm'))

const FALLBACK_ASPECT = { desktop: 1.6, tablet: 0.75, mobile: 0.46 } as const
const MARKDOWN_SIZE = {
  desktop: { panelsPerRow: 3, imageWidth: 260 },
  tablet: { panelsPerRow: 3, imageWidth: 220 },
  mobile: { panelsPerRow: 4, imageWidth: 180 },
} as const

export interface StoryPreviewProps {
  open: boolean
  meta: Meta
  title?: string
  steps: StoryStep[]
  viewModel: VersionViewModel
  storyUrl: string | null
  resolveImageUrl?: (path: string) => string
  onOpenChange: (open: boolean) => void
}

export function StoryPreview({ open, onOpenChange, ...content }: StoryPreviewProps) {
  const t = useViewerText()
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      ariaLabel={t('storylinePreview')}
      className="w-full max-w-[1080px] bg-card pb-[env(safe-area-inset-bottom)] text-card-foreground max-sm:rounded-none"
    >
      <StoryPreviewContent {...content} onClose={() => onOpenChange(false)} />
    </Drawer>
  )
}

type StoryLayoutChoice = 'side' | 'sequence'

const tabOf = (columnKey: string | null | undefined) => (columnKey ? `column:${columnKey}` : 'auto')

type MarkdownAccess = 'open' | 'local' | 'private'

const MARKDOWN_NOTICE = {
  local: 'localImages',
  private: 'privateImages',
} as const satisfies Record<Exclude<MarkdownAccess, 'open'>, ViewerTextKey>

const subscribeToNothing = () => () => {}

function usePageUrl(): string | undefined {
  return useSyncExternalStore(
    subscribeToNothing,
    () => document.baseURI,
    () => undefined,
  )
}

function toAbsoluteUrl(url: string, base: string | undefined): string {
  return URL.canParse(url, base) ? new URL(url, base).href : url
}

function useMarkdownAccess(imageUrls: readonly string[]): MarkdownAccess {
  const isLocal = !imageUrls.every(isPublicUrl)
  const [closedUrls, setClosedUrls] = useState<ReadonlySet<string>>(() => new Set())
  const urlList = imageUrls.join('\n')

  useEffect(() => {
    if (isLocal || urlList === '') return
    let isStale = false
    for (const url of new Set(urlList.split('\n'))) {
      void isImageOpenToEveryone(url).then((isOpen) => {
        if (!isOpen && !isStale) setClosedUrls((known) => new Set(known).add(url))
      })
    }
    return () => {
      isStale = true
    }
  }, [isLocal, urlList])

  if (isLocal) return 'local'
  return imageUrls.some((url) => closedUrls.has(url)) ? 'private' : 'open'
}

function describePanels(panels: readonly StoryPanel[]): string {
  return panels
    .map(({ number, title, next }) => `${number}. ${title}${next?.label ? ` (${next.label})` : ''}`)
    .join(' → ')
}

function StoryPreviewContent({
  meta,
  title,
  steps,
  viewModel,
  storyUrl,
  resolveImageUrl,
  onClose,
}: Omit<StoryPreviewProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const t = useViewerText()
  const { resolvedTheme } = useTheme()
  const columns = useMemo(() => listStoryColumns(steps, meta), [steps, meta])
  const { columnKey: canvasColumnKey } = useCoverChoice()
  const [chosenTab, setChosenTab] = useState(() => tabOf(canvasColumnKey))
  const [isShowingChanges, setIsShowingChanges] = useState(true)
  const [isShowingBefore, setIsShowingBefore] = useState(false)
  const [layout, setLayout] = useState<StoryLayoutChoice>('side')
  const [chosenAreas, setChosenAreas] = useState<ChosenAreas>(() => new Map())

  const columnKey = columns.find(({ key }) => tabOf(key) === chosenTab)?.key ?? null
  const column = steps[0] && pickCover(steps[0].card, meta, { columnKey }).column
  const frame = column ? resolveFrame(column, meta.frame) : 'desktop'
  const { targetVersion, baseVersion, isDiffEnabled } = viewModel
  const heading = title ? `${meta.name} · ${title}` : meta.name
  const hasChanges = isDiffEnabled && steps.some(({ changeType }) => changeType)
  const versionLabel = storyVersionLabel(targetVersion, hasChanges && isShowingChanges ? baseVersion : null)

  const panels = useMemo(
    () =>
      buildStoryPanels(
        steps,
        storyEdges(viewModel),
        { meta, columnKey, isShowingChanges, isShowingBefore, targetVersion, baseVersion },
        t,
      ),
    [steps, viewModel, meta, columnKey, isShowingChanges, isShowingBefore, targetVersion, baseVersion, t],
  )
  const fileName = `${heading.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}-v${targetVersion}-storyline`
  const story = { heading, versionLabel, panels, fileName, mode: resolvedTheme, resolveImageUrl }

  return (
    <>
      <header className="flex shrink-0 items-start gap-x-4 gap-y-2 border-b border-border px-5 py-3 max-sm:flex-wrap">
        <h2 className="min-w-0 py-1 text-[16px] font-bold tracking-tight max-sm:flex-1 sm:max-w-2/5"><MapText>{title ?? t('storyline')}</MapText></h2>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 max-sm:order-last max-sm:basis-full sm:flex-1">
          <Tabs value={layout} onValueChange={setLayout} variant="segment">
            <TabsList aria-label={t('storyLayout')} className="h-8 rounded-lg bg-muted p-0.5">
              <TabsTrigger value="side" className="h-7 rounded-md px-2.5 text-xs font-medium">
                {t('sideBySide')}
              </TabsTrigger>
              <TabsTrigger value="sequence" className="h-7 rounded-md px-2.5 text-xs font-medium">
                {t('inSequence')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {columns.length > 1 && (
            <Tabs value={tabOf(columnKey)} onValueChange={setChosenTab} variant="segment">
              <TabsList aria-label={t('screen')} className="h-8 rounded-lg bg-muted p-0.5">
                {[{ key: null, label: t('autoColumn') }, ...columns].map(({ key, label }) => (
                  <TabsTrigger key={tabOf(key)} value={tabOf(key)} className="h-7 rounded-md px-2.5 text-xs font-medium">
                    <MapText>{label}</MapText>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
          {hasChanges && (
            <>
              <Option label={t('changes')} isOn={isShowingChanges} onChange={setIsShowingChanges} />
              <Option label={t('beforeAndAfter')} isOn={isShowingBefore} onChange={setIsShowingBefore} />
            </>
          )}
        </div>
        <button
          type="button"
          aria-label={t('closePreview')}
          onClick={onClose}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" />
        </button>
      </header>

      {layout === 'sequence' ? (
        <Suspense fallback={<div className="flex-1 bg-muted/50" />}>
          <StoryFilm
            {...story}
            fallbackAspect={FALLBACK_ASPECT[frame]}
            description={describePanels(panels)}
            chosenAreas={chosenAreas}
            onChooseAreas={setChosenAreas}
          />
        </Suspense>
      ) : (
        <StorySheet {...story} frame={frame} storyUrl={storyUrl} />
      )}
    </>
  )
}

interface StorySheetProps {
  heading: string
  versionLabel: string
  panels: StoryPanel[]
  frame: keyof typeof FALLBACK_ASPECT
  fileName: string
  mode: 'light' | 'dark'
  storyUrl: string | null
  resolveImageUrl?: (path: string) => string
}

function StorySheet({ heading, versionLabel, panels, frame, fileName, mode, storyUrl, resolveImageUrl }: StorySheetProps) {
  const t = useViewerText()
  const [message, setMessage] = useState('')
  const canvasInput = useMemo<StoryCanvasInput>(
    () => ({
      heading,
      versionLabel,
      panels,
      fallbackAspect: FALLBACK_ASPECT[frame],
      mode,
      resolveImageUrl,
      label: t,
    }),
    [heading, versionLabel, panels, frame, mode, resolveImageUrl, t],
  )
  const { canvasRef, state } = useStoryCanvas(canvasInput)

  const pageUrl = usePageUrl()
  const imageUrl = (path: string) => toAbsoluteUrl(resolveImageUrl ? resolveImageUrl(path) : path, pageUrl)
  const imageUrls = panels.flatMap(({ frames }) => frames.flatMap(({ image }) => (image ? [imageUrl(image)] : [])))
  const markdownAccess = useMarkdownAccess(imageUrls)

  const readPng = () =>
    canvasRef.current ? canvasToPng(canvasRef.current) : Promise.reject(new Error('Nothing is drawn yet'))
  const report = async (delivery: Promise<Delivery>) => setMessage(t(DELIVERY_TEXT[await delivery]))

  const copyMarkdown = () => {
    const markdown = formatStoryMarkdown({
      ...MARKDOWN_SIZE[frame],
      name: heading,
      versionLabel,
      panels,
      imageUrl,
      storyUrl: storyUrl && isPublicUrl(storyUrl) ? new URL(storyUrl).href : null,
      text: t,
    })
    void report(copyTextOrSave(markdown, `${fileName}.md`))
  }

  const isReady = state.status === 'ready'
  const notice = [
    state.status === 'failed' ? t(DELIVERY_TEXT.failed) : '',
    isReady && state.unreadableCount > 0
      ? t(state.unreadableCount === 1 ? 'oneImageLeftOut' : 'imagesLeftOut', { count: state.unreadableCount })
      : '',
    markdownAccess === 'open' ? '' : t(MARKDOWN_NOTICE[markdownAccess]),
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <div
        tabIndex={0}
        role="group"
        aria-label={t('preview')}
        data-drawer-no-drag
        className="min-h-0 flex-1 overflow-auto bg-muted/50 p-5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:p-3"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={describePanels(panels)}
          data-story-state={state.status}
          style={isReady ? { width: state.width } : undefined}
          className={cn(
            'mx-auto block h-auto max-w-full rounded-xl border border-border bg-card shadow-sm max-sm:max-w-[680px] transition-opacity duration-150 motion-reduce:transition-none',
            !isReady && 'opacity-0',
          )}
        />
      </div>

      <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        <ExportButton
          icon={Copy}
          label={t('copyPng')}
          isPrimary
          isDisabled={!isReady}
          onClick={() => void report(copyPngOrSave(readPng(), `${fileName}.png`))}
        />
        <ExportButton
          icon={Download}
          label={t('savePng')}
          isDisabled={!isReady}
          onClick={() => void report(savePng(readPng(), `${fileName}.png`))}
        />
        <ExportButton
          icon={FileText}
          label={t('copyMarkdown')}
          isDisabled={markdownAccess !== 'open'}
          onClick={copyMarkdown}
        />
        <p className="text-[12px] text-muted-foreground">{notice}</p>
        <p role="status" aria-live="polite" className="ml-auto text-[12px] font-medium text-foreground">
          {message}
        </p>
      </footer>
    </>
  )
}
