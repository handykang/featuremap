import {
  FeatureMapViewer,
  applyViewerLink,
  parseViewerLink,
  toViewerDefaults,
  useIsPhone,
  type ReplayControls,
  type ViewerLinkState,
} from '@featuremap/react'
import { localizeMap, type Language } from '@featuremap/schema/browser'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AppButton } from './AppButton'
import { PageLoading, PageProblem, PageProblemNotice } from './PageStatus'
import { pageLanguage, readSavedLanguage, saveLanguage } from './page-language'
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

export function App() {
  const [payload, setPayload] = useState<BundlePayload | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [isRetrying, setIsRetrying] = useState(false)
  const [revision, setRevision] = useState(0)
  const [lastGood, setLastGood] = useState<Extract<BundlePayload, { ok: true }> | null>(null)

  useEffect(() => {
    let cancelled = false
    const refresh = () => {
      void loadBundle().then((next) => {
        if (cancelled) return
        setPayload(next)
        setIsRetrying(false)
        if (next.ok) {
          setLastGood(next)
          setRevision((value) => value + 1)
        }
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
  }, [attempt])
  const retry = () => {
    setIsRetrying(true)
    setAttempt((value) => value + 1)
  }

  const shown = payload?.ok ? payload : lastGood
  const resolveImageUrl = useMemo(() => {
    if (!shown) return undefined
    return shown.files ? makeEmbeddedResolver(shown.files) : makeImageResolver(shown.assetBase)
  }, [shown])

  const shownDocument = shown?.document
  const isPhone = useIsPhone()
  const defaultView = shown?.reader && isPhone ? 'list' : undefined
  const viewerDefaults = useMemo(
    () => (shownDocument ? toViewerDefaults(parseViewerLink(window.location.search, shownDocument, { defaultView, savedLanguage: readSavedLanguage() })) : null),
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

  const [pickedLanguage, setPickedLanguage] = useState<Language | null>(null)
  const wantedLanguage = pickedLanguage ?? viewerDefaults?.language
  const shownMeta = useMemo(
    () => (shownDocument ? localizeMap(shownDocument, wantedLanguage ?? shownDocument.meta.lang).document.meta : null),
    [shownDocument, wantedLanguage],
  )
  const pickLanguage = useCallback((language: Language) => {
    setPickedLanguage(language)
    saveLanguage(language)
  }, [])
  const isNamedAfterMap = shown?.title === shownDocument?.meta.name
  const pageTitle = isNamedAfterMap ? shownMeta?.name : shown?.title

  useEffect(() => {
    if (pageTitle) document.title = pageTitle
  }, [pageTitle])

  useEffect(() => {
    if (shownMeta) document.documentElement.lang = shownMeta.lang
  }, [shownMeta])

  return (
    <div className="fm-app-shell">
      {shown && shownMeta ? (
        <FeatureMapViewer
          key={revision}
          document={shown.document}
          checks={shown.checks}
          resolveImageUrl={resolveImageUrl}
          {...viewerDefaults}
          {...presentation}
          language={wantedLanguage}
          onLanguageChange={pickLanguage}
          {...(shown.reader ? readerProps(shown.reader, shownMeta) : {})}
          headerExtra={shown.reader?.button && <AppButton {...shown.reader.button} />}
          onLinkStateChange={syncUrl}
          buildShareUrl={hasShareableAddress() ? buildShareUrl : undefined}
        />
      ) : payload?.ok === false ? (
        <PageProblem language={pageLanguage()} problem={payload} isRetrying={isRetrying} onRetry={retry} />
      ) : (
        <PageLoading language={pageLanguage()} />
      )}
      {shown && payload?.ok === false && <PageProblemNotice language={pageLanguage()} problem={payload} />}
    </div>
  )
}
