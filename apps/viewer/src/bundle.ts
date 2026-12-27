import type { ReplayControls, ThemeMode } from '@featuremap/react'
import type { FeatureMapDocument, ValidationIssue } from '@featuremap/schema/browser'

export const DEV_DATA_URL = '/__featuremap/data.json'
export const DEV_EVENTS_URL = '/__featuremap/events'
export const STATIC_BUNDLE_URL = './featuremap-bundle.json'

export type BundlePayload =
  | { ok: true; document: FeatureMapDocument; assetBase: string; title?: string }
  | { ok: false; issues: ValidationIssue[] }

declare global {
  interface Window {
    __FEATUREMAP_DATA__?: BundlePayload
    __FEATUREMAP_DEV__?: boolean
    __FEATUREMAP_PRESENT__?: { replayId: string; theme: ThemeMode }
    __FEATUREMAP_REPLAY__?: ReplayControls
  }
}

export function isDevMode(): boolean {
  return window.__FEATUREMAP_DEV__ === true
}

export async function loadBundle(fetchImpl: typeof fetch = fetch): Promise<BundlePayload> {
  if (window.__FEATUREMAP_DATA__) return window.__FEATUREMAP_DATA__
  const url = isDevMode() ? DEV_DATA_URL : STATIC_BUNDLE_URL
  const response = await fetchImpl(url, { cache: 'no-store' })
  if (!response.ok) {
    return { ok: false, issues: [{ path: '', message: `failed to load ${url} (HTTP ${response.status})` }] }
  }
  return (await response.json()) as BundlePayload
}

export function makeImageResolver(assetBase: string): (imagePath: string) => string {
  const base = assetBase.endsWith('/') ? assetBase : `${assetBase}/`
  return (imagePath) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(imagePath)) return imagePath
    const clean = imagePath.replace(/^\.?\/+/, '')
    return `${base}${clean.split('/').map(encodeURIComponent).join('/')}`
  }
}
