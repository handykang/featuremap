import type { FeatureMapViewerProps, ReplayControls, ThemeMode, ThemeSetting } from '@featuremap/react'
import type { FeatureMapDocument, ShownChecks, ValidationIssue } from '@featuremap/schema/browser'

export const DEV_DATA_URL = '/__featuremap/data.json'
export const DEV_EVENTS_URL = '/__featuremap/events'
export const STATIC_BUNDLE_URL = './featuremap-bundle.json'
const EXTERNAL_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i
const MISSING_FILE_URL = 'data:,'

export interface ReaderPayload {
  theme: ThemeSetting
  home?: string
  logo?: string
  button?: { label: string; href: string }
}

export type BundlePayload =
  | { ok: true; document: FeatureMapDocument; assetBase: string; files?: Record<string, string>; title?: string; reader?: ReaderPayload; checks?: ShownChecks }
  | { ok: false; issues: ValidationIssue[]; isUnreachable?: boolean }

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
  const embedded = window.__FEATUREMAP_DATA__
  if (embedded) return embedded.ok && embedded.reader ? { ...embedded, reader: { logo: pageIconUrl(), ...embedded.reader } } : embedded
  const url = isDevMode() ? DEV_DATA_URL : STATIC_BUNDLE_URL
  try {
    const response = await fetchImpl(url, { cache: 'no-store' })
    if (!response.ok) return unreachable(`failed to load ${url} (HTTP ${response.status})`)
    return (await response.json()) as BundlePayload
  } catch (error) {
    return unreachable(`failed to load ${url}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const unreachable = (message: string): BundlePayload => ({ ok: false, isUnreachable: true, issues: [{ path: '', message }] })

export function makeImageResolver(assetBase: string): (imagePath: string) => string {
  const base = assetBase.endsWith('/') ? assetBase : `${assetBase}/`
  return (imagePath) => {
    if (EXTERNAL_URL.test(imagePath)) return imagePath
    const clean = imagePath.replace(/^\.?\/+/, '')
    return `${base}${clean.split('/').map(encodeURIComponent).join('/')}`
  }
}

const objectUrls = new Map<string, string>()

interface NativeBase64 {
  fromBase64?: (text: string) => Uint8Array<ArrayBuffer>
}

function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
  const { fromBase64 } = Uint8Array as NativeBase64
  if (fromBase64) return fromBase64.call(Uint8Array, text)
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function readEmbeddedFile(id: string): Blob | null {
  const element = document.getElementById(id)
  if (!element) return null
  const bytes = decodeBase64(element.textContent ?? '')
  element.remove()
  return new Blob([bytes], { type: element.dataset.type })
}

function objectUrlOf(id: string): string {
  const known = objectUrls.get(id)
  if (known) return known
  const file = readEmbeddedFile(id)
  const url = file ? URL.createObjectURL(file) : MISSING_FILE_URL
  objectUrls.set(id, url)
  return url
}

export function makeEmbeddedResolver(files: Readonly<Record<string, string>>): (reference: string) => string {
  const idByReference = new Map(Object.entries(files))
  return (reference) => {
    if (reference.startsWith('//')) return `https:${reference}`
    if (EXTERNAL_URL.test(reference)) return reference
    const id = idByReference.get(reference)
    return id === undefined ? MISSING_FILE_URL : objectUrlOf(id)
  }
}

export function hasShareableAddress(): boolean {
  return /^https?:$/.test(window.location.protocol)
}

export function rememberInAddress(url: string): void {
  if (url === window.location.href) return
  try {
    window.history.replaceState(null, '', url)
  } catch {
    return
  }
}

function pageIconUrl(): string | undefined {
  return document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href
}

const HOME_LABEL = { en: 'Back to {name}', ko: '{name} 홈으로', ja: '{name}のホームへ' }

export function readerProps({ theme, home, logo }: ReaderPayload, { name, lang }: FeatureMapDocument['meta']): Partial<FeatureMapViewerProps> {
  return {
    isReader: true,
    theme,
    logoUrl: logo,
    ...(home ? { brandLink: { href: home, label: HOME_LABEL[lang].replace('{name}', () => name) } } : {}),
  }
}
