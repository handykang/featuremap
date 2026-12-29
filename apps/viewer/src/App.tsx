import {
  FeatureMapViewer,
  applyViewerLink,
  parseViewerLink,
  toViewerDefaults,
  useIsPhone,
  type ReplayControls,
  type ViewerLinkState,
} from '@featuremap/react'
import { formatIssue } from '@featuremap/schema/browser'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AppButton } from './AppButton'
import {
  DEV_EVENTS_URL,
  hasShareableAddress,
  isDevMode,
  loadBundle,
  makeEmbeddedResolver,
  makeImageResolver,
  readerProps,
  rememberInAddress,
  type BundlePayload,
} from './bundle'

const present = window.__FEATUREMAP_PRESENT__
const presentation = present
  ? {
      defaultReplayId: present.replayId,
      defaultTheme: present.theme,
      isPresenting: true,
      onReplayReady: (controls: ReplayControls) => {
        window.__FEATUREMAP_REPLAY__ = controls
      },
    }
  : undefined

const LOADING_TEXT = document.documentElement.lang === 'ko' ? '불러오는 중…' : 'Loading…'

function describeIssueCount(count: number): string {
  if (document.documentElement.lang === 'ko') return `문제 ${count}개: JSON을 고치고 저장하면 다시 보입니다`
  return `${count} issue${count === 1 ? '' : 's'} — fix the JSON and save to recover`
}

export function App() {
  const [payload, setPayload] = useState<BundlePayload | null>(null)
  const [revision, setRevision] = useState(0)
  const [lastGood, setLastGood] = useState<Extract<BundlePayload, { ok: true }> | null>(null)

  useEffect(() => {
    let cancelled = false
    const refresh = () => {
      loadBundle()
        .then((next) => {
          if (cancelled) return
          setPayload(next)
          if (next.ok) {
            setLastGood(next)
            setRevision((value) => value + 1)
          }
        })
        .catch((error: unknown) => {
          if (cancelled) return
          const message = error instanceof Error ? error.message : String(error)
          setPayload({ ok: false, issues: [{ path: '', message }] })
        })
    }
    refresh()
    if (!isDevMode()) return () => { cancelled = true }
    const events = new EventSource(DEV_EVENTS_URL)
    events.addEventListener('update', refresh)
    return () => {
      cancelled = true
      events.close()
    }
  }, [])

  const shown = payload?.ok ? payload : lastGood
  const resolveImageUrl = useMemo(() => {
    if (!shown) return undefined
    return shown.files ? makeEmbeddedResolver(shown.files) : makeImageResolver(shown.assetBase)
  }, [shown])

  const shownDocument = shown?.document
  const isPhone = useIsPhone()
  const defaultView = shown?.reader && isPhone ? 'list' : 'canvas'
  const viewerDefaults = useMemo(
    () => (shownDocument ? toViewerDefaults(parseViewerLink(window.location.search, shownDocument, { defaultView })) : null),
    [shownDocument, defaultView],
  )
  const syncUrl = useCallback(
    (state: ViewerLinkState) => {
      if (!shownDocument) return
      rememberInAddress(applyViewerLink(window.location.href, state, shownDocument, { defaultView }))
    },
    [shownDocument, defaultView],
  )
  const buildShareUrl = useCallback(
    (state: ViewerLinkState) => (shownDocument ? applyViewerLink(window.location.href, state, shownDocument) : window.location.href),
    [shownDocument],
  )

  useEffect(() => {
    if (shown?.title) document.title = shown.title
  }, [shown?.title])

  useEffect(() => {
    if (shownDocument) document.documentElement.lang = shownDocument.meta.lang
  }, [shownDocument])

  return (
    <div className="fm-app-shell">
      {shown ? (
        <FeatureMapViewer
          key={revision}
          document={shown.document}
          checks={shown.checks}
          resolveImageUrl={resolveImageUrl}
          {...viewerDefaults}
          {...presentation}
          {...(shown.reader ? readerProps(shown.reader, shown.document.meta) : {})}
          headerExtra={shown.reader?.button && <AppButton {...shown.reader.button} />}
          onLinkStateChange={syncUrl}
          buildShareUrl={hasShareableAddress() ? buildShareUrl : undefined}
        />
      ) : payload === null ? (
        <div className="p-6 text-sm text-muted-foreground">{LOADING_TEXT}</div>
      ) : null}
      {payload && !payload.ok && (
        <div
          role="alert"
          className={
            shown
              ? 'fixed right-4 bottom-4 z-50 max-w-lg rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-900 shadow-xl'
              : 'm-6 max-w-2xl rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-900'
          }
        >
          <p className="text-xs font-bold">
            {describeIssueCount(payload.issues.length)}
          </p>
          <ul className="mt-1 list-disc pl-4 font-mono text-[11px] whitespace-pre-wrap">
            {payload.issues.map((issue, index) => (
              <li key={index}>{formatIssue(issue)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
