import {
  Alert,
  AlertClose,
  AlertContent,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  FeatureMapViewer,
  type ThemeMode,
  type ViewerMode,
} from '@featuremap/react'
import { formatIssues, type FeatureMapDocument } from '@featuremap/schema/browser'
import { AlertTriangle, Upload } from 'lucide-react'
import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import { chulgangDocument, multiFileDocument, photoSorterDocument, singleFileDocument } from 'virtual:featuremap-examples'
import { parseUploadedDataset } from './dataset-loader'
import { resolveChulgangImageUrl, resolvePhotoSorterImageUrl } from './image-url'

type DatasetKey = 'photosorter' | 'multi' | 'single' | 'chulgang' | 'custom'

const PRESETS: ReadonlyArray<{ key: Exclude<DatasetKey, 'custom'>; label: string; title: string }> = [
  { key: 'photosorter', label: 'PhotoSorter', title: 'PhotoSorter (Real Screenshots)' },
  { key: 'multi', label: 'Shopfront', title: 'Shopfront (Multi-file)' },
  { key: 'single', label: 'Single', title: 'Single-file' },
  { key: 'chulgang', label: '출강이오', title: '출강이오 (한국어 샘플)' },
]

const PHOTOSORTER_COMPARE = { target: '1.1.0', base: '1.0.0' } as const
const CHULGANG_COMPARE = { target: '2.1.0', base: '2.0.0' } as const

interface InitialQueryState {
  view: ViewerMode
  theme: ThemeMode
  diff: boolean | undefined
  version?: string
  base?: string
  flow: string
  card: string | null
  cmdk: boolean
}

function readInitialQueryState(): InitialQueryState {
  if (typeof window === 'undefined') {
    return { view: 'list', theme: 'light', diff: undefined, flow: 'all', card: null, cmdk: false }
  }
  const params = new URLSearchParams(window.location.search)
  const view = params.get('view') === 'canvas' ? 'canvas' : 'list'
  const theme = params.get('theme') === 'dark' ? 'dark' : 'light'
  const diffParam = params.get('diff')
  const diff = diffParam === null ? undefined : diffParam === '1' || diffParam === 'true'
  const version = params.get('version') ?? undefined
  const base = params.get('base') ?? undefined
  const flow = params.get('flow') ?? 'all'
  const card = params.get('card')
  const cmdk = params.get('cmdk') === '1' || params.get('cmdk') === 'true'

  return { view, theme, diff, version, base, flow, card, cmdk }
}

export function App() {
  const initial = useMemo(() => readInitialQueryState(), [])
  const [activeDataset, setActiveDataset] = useState<DatasetKey>('photosorter')
  const [customDocument, setCustomDocument] = useState<FeatureMapDocument | null>(null)
  const [customLabel, setCustomLabel] = useState<string>('')
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const document =
    activeDataset === 'single'
      ? singleFileDocument
      : activeDataset === 'multi'
        ? multiFileDocument
        : activeDataset === 'chulgang'
          ? chulgangDocument
          : activeDataset === 'custom' && customDocument
          ? customDocument
          : photoSorterDocument

  const isPhotoSorter = document === photoSorterDocument
  const isChulgang = document === chulgangDocument
  const compare = isPhotoSorter ? PHOTOSORTER_COMPARE : isChulgang ? CHULGANG_COMPARE : undefined
  const defaultTargetVersion = initial.version ?? compare?.target
  const defaultBaseVersion = initial.base ?? compare?.base
  const defaultDiffEnabled = initial.diff ?? compare !== undefined

  const handleUploadChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files
    if (!fileList || fileList.length === 0) return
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
            onClick={() => setActiveDataset(preset.key)}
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
        defaultView={initial.view}
        defaultTheme={initial.theme}
        defaultDiffEnabled={defaultDiffEnabled}
        defaultTargetVersion={defaultTargetVersion}
        defaultBaseVersion={defaultBaseVersion}
        resolveImageUrl={isPhotoSorter ? resolvePhotoSorterImageUrl : isChulgang ? resolveChulgangImageUrl : undefined}
        defaultFlowId={initial.flow}
        defaultSelectedCardId={initial.card}
        defaultCommandPaletteOpen={initial.cmdk}
        headerExtra={headerControls}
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
