import {
  Alert,
  AlertClose,
  AlertContent,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  ALL_FLOWS,
  FeatureMapViewer,
  applyViewerLink,
  parseViewerLink,
  toViewerDefaults,
  type ThemeMode,
  type ViewerLinkState,
} from '@featuremap/react'
import { formatIssues, type FeatureMapDocument } from '@featuremap/schema/browser'
import { AlertTriangle, Upload } from 'lucide-react'
import { useCallback, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { chulgangDocument, multiFileDocument, photoSorterDocument, singleFileDocument } from 'virtual:featuremap-examples'
import { parseUploadedDataset } from './dataset-loader'
import { DEFAULT_PRESET, parseDatasetParam, withDatasetParam, type PresetKey } from './dataset-param'
import { resolveChulgangImageUrl, resolvePhotoSorterImageUrl } from './image-url'
import { checkUploadLimits } from './upload-limits'

type DatasetKey = PresetKey | 'custom'

const PRESETS: ReadonlyArray<{ key: PresetKey; label: string; title: string }> = [
  { key: 'photosorter', label: 'PhotoSorter', title: 'PhotoSorter (Real Screenshots)' },
  { key: 'shopfront', label: 'Shopfront', title: 'Shopfront (Multi-file)' },
  { key: 'single', label: 'Single', title: 'Single-file' },
  { key: 'chulgang', label: '출강이오', title: '출강이오 (한국어 샘플)' },
]

const PHOTOSORTER_COMPARE = { target: '1.1.0', base: '1.0.0' } as const
const CHULGANG_COMPARE = { target: '2.1.0', base: '2.0.0' } as const

interface DemoQueryState {
  theme: ThemeMode
  cmdk: boolean
}

const PRESET_DOCUMENTS: Record<PresetKey, FeatureMapDocument> = {
  photosorter: photoSorterDocument,
  shopfront: multiFileDocument,
  single: singleFileDocument,
  chulgang: chulgangDocument,
}

const PRESET_COMPARE: Partial<Record<PresetKey, { target: string; base: string }>> = {
  photosorter: PHOTOSORTER_COMPARE,
  chulgang: CHULGANG_COMPARE,
}

function readDemoQueryState(): DemoQueryState {
  const params = new URLSearchParams(window.location.search)
  const cmdk = params.get('cmdk')
  return { theme: params.get('theme') === 'dark' ? 'dark' : 'light', cmdk: cmdk === '1' || cmdk === 'true' }
}

function readLinkState(preset: PresetKey): ViewerLinkState {
  const search = window.location.search
  const params = new URLSearchParams(search)
  const parsed = parseViewerLink(search, PRESET_DOCUMENTS[preset])
  const compare = PRESET_COMPARE[preset]
  const hasVersionParams = params.has('diff') || params.has('v') || params.has('version')
  if (!compare || hasVersionParams) return parsed
  return { ...parsed, version: compare.target, diffBase: compare.base }
}

export function App() {
  const demo = useMemo(readDemoQueryState, [])
  const initialPreset = useMemo(() => parseDatasetParam(new URLSearchParams(window.location.search).get('dataset')), [])
  const [activeDataset, setActiveDataset] = useState<DatasetKey>(initialPreset)
  const [restoredLink, setRestoredLink] = useState<ViewerLinkState | null>(() => readLinkState(initialPreset))
  const [customDocument, setCustomDocument] = useState<FeatureMapDocument | null>(null)
  const [customLabel, setCustomLabel] = useState<string>('')
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const document =
    activeDataset === 'custom' ? (customDocument ?? photoSorterDocument) : PRESET_DOCUMENTS[activeDataset]
  const presetKey = activeDataset === 'custom' ? null : activeDataset
  const isPhotoSorter = document === photoSorterDocument
  const isChulgang = document === chulgangDocument
  const compare = presetKey ? PRESET_COMPARE[presetKey] : undefined
  const viewerDefaults = restoredLink
    ? toViewerDefaults(restoredLink)
    : {
        defaultView: 'list' as const,
        defaultFlowId: ALL_FLOWS,
        defaultSelectedCardId: null,
        defaultTargetVersion: compare?.target,
        defaultBaseVersion: compare?.base,
        defaultDiffEnabled: compare !== undefined,
      }

  const syncUrl = useCallback(
    (state: ViewerLinkState) => {
      const withDataset = presetKey ? withDatasetParam(window.location.href, presetKey) : window.location.href
      const next = applyViewerLink(withDataset, state, document, { keepExplicitDiffOff: compare !== undefined })
      if (next !== window.location.href) window.history.replaceState(null, '', next)
    },
    [presetKey, document, compare],
  )

  const buildShareUrl = useCallback(
    (state: ViewerLinkState) => {
      const withDataset = withDatasetParam(window.location.href, presetKey ?? DEFAULT_PRESET)
      return applyViewerLink(withDataset, state, document, { keepExplicitDiffOff: compare !== undefined })
    },
    [presetKey, document, compare],
  )

  const selectPreset = (key: PresetKey) => {
    setRestoredLink(null)
    setActiveDataset(key)
  }

  const handleUploadChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files
    if (!fileList || fileList.length === 0) return
    const limit = checkUploadLimits(Array.from(fileList))
    if (!limit.ok) {
      setUploadError(limit.message)
      event.target.value = ''
      return
    }
    try {
      const files = await Promise.all(
        Array.from(fileList).map(async (file) => ({
          name: file.webkitRelativePath || file.name,
          content: await file.text(),
        })),
      )
      const parsed = parseUploadedDataset(files)
      if (!parsed.ok) {
        setUploadError(formatIssues(parsed.issues))
        return
      }
      setUploadError(null)
      setCustomDocument(parsed.document)
      setCustomLabel(parsed.sourceLabel)
      setRestoredLink(null)
      setActiveDataset('custom')
    } finally {
      event.target.value = ''
    }
  }

  const headerControls = (
    <div className="hidden shrink-0 items-center gap-1.5 xl:flex">
      <div className="inline-flex h-8 items-center rounded-lg border border-border bg-muted/70 p-0.5 text-[11px] font-medium">
        {PRESETS.map((preset) => (
          <button
            key={preset.key}
            type="button"
            aria-label={preset.title}
            title={preset.title}
            onClick={() => selectPreset(preset.key)}
            className={
              activeDataset === preset.key
                ? 'h-6.5 rounded-md bg-card px-2 font-semibold text-foreground shadow-xs whitespace-nowrap'
                : 'h-6.5 rounded-md px-2 text-muted-foreground hover:text-foreground whitespace-nowrap'
            }
          >
            {preset.label}
          </button>
        ))}
        {customDocument && (
          <button
            type="button"
            onClick={() => setActiveDataset('custom')}
            className={
              activeDataset === 'custom'
                ? 'h-6.5 max-w-[96px] truncate rounded-md bg-card px-2 font-semibold text-foreground shadow-xs'
                : 'h-6.5 max-w-[96px] truncate rounded-md px-2 text-muted-foreground hover:text-foreground'
            }
          >
            {customLabel || 'uploaded'}
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        multiple
        onChange={handleUploadChange}
        className="hidden"
      />
      <button
        type="button"
        aria-label="Load JSON"
        onClick={() => fileInputRef.current?.click()}
        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2 text-[11.5px] font-medium text-secondary-foreground whitespace-nowrap transition-colors hover:bg-muted hover:text-foreground active:scale-[0.96]"
      >
        <Upload className="size-3.5" />
        JSON
      </button>
    </div>
  )

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <FeatureMapViewer
        key={activeDataset}
        document={document}
        {...viewerDefaults}
        defaultTheme={demo.theme}
        resolveImageUrl={isPhotoSorter ? resolvePhotoSorterImageUrl : isChulgang ? resolveChulgangImageUrl : undefined}
        defaultCommandPaletteOpen={demo.cmdk}
        headerExtra={headerControls}
        onLinkStateChange={syncUrl}
        buildShareUrl={activeDataset === 'custom' ? undefined : buildShareUrl}
      />

      {uploadError && (
        <div className="fixed right-4 bottom-4 z-50 w-full max-w-md">
          <Alert
            variant="destructive"
            className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-900 shadow-xl dark:border-rose-500/40 dark:bg-rose-950/95 dark:text-rose-100"
          >
            <AlertIcon className="text-rose-600 dark:text-rose-300">
              <AlertTriangle className="size-4" />
            </AlertIcon>
            <AlertContent>
              <AlertTitle className="text-xs font-bold">Failed to load JSON</AlertTitle>
              <AlertDescription className="mt-1 whitespace-pre-wrap font-mono text-[11px]">
                {uploadError}
              </AlertDescription>
            </AlertContent>
            <AlertClose onClick={() => setUploadError(null)} />
          </Alert>
        </div>
      )}
    </div>
  )
}
