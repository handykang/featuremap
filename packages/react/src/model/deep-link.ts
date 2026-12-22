import type { FeatureMapDocument } from '@featuremap/schema/browser'
import type { ViewerMode } from '../components/TopControlBar'
import { getDefaultCompareBaseVersion, listComparableBaseVersions, listVersionOptions } from './versions'

export const ALL_FLOWS = 'all'

export interface ViewerLinkState {
  flowId: string
  cardId: string | null
  view: ViewerMode
  version: string
  diffBase: string | null
}

export interface ViewerLinkDefaults {
  defaultView: ViewerMode
  defaultFlowId: string
  defaultSelectedCardId: string | null
  defaultTargetVersion: string
  defaultBaseVersion: string | undefined
  defaultDiffEnabled: boolean
}

const OWNED_PARAMS = ['flow', 'card', 'view', 'v', 'diff', 'version', 'base'] as const
const TRUTHY_FLAGS = new Set(['1', 'true'])

function resolveVersion(document: FeatureMapDocument, requested: string | null): string {
  const selectable = listVersionOptions(document).filter((option) => option.hasSnapshot)
  return selectable.find((option) => option.version === requested)?.version ?? document.meta.currentVersion
}

function resolveDiffBase(
  document: FeatureMapDocument,
  version: string,
  requested: string | null,
  legacyBase: string | null,
): string | null {
  if (requested === null) return null
  const comparable = listComparableBaseVersions(document, version).map((option) => option.version)
  if (comparable.includes(requested)) return requested
  if (!TRUTHY_FLAGS.has(requested)) return null
  if (legacyBase !== null && comparable.includes(legacyBase)) return legacyBase
  return getDefaultCompareBaseVersion(document, version)
}

function resolveCardId(document: FeatureMapDocument, requested: string | null): string | null {
  if (!requested) return null
  return document.flows.some((flow) => flow.cards.some((card) => card.id === requested)) ? requested : null
}

export function parseViewerLink(search: string, document: FeatureMapDocument): ViewerLinkState {
  const params = new URLSearchParams(search)
  const requestedFlow = params.get('flow')
  const flowId =
    requestedFlow && document.flows.some((flow) => flow.id === requestedFlow) ? requestedFlow : ALL_FLOWS
  const version = resolveVersion(document, params.get('v') ?? params.get('version'))
  return {
    flowId,
    cardId: resolveCardId(document, params.get('card')),
    view: params.get('view') === 'canvas' ? 'canvas' : 'list',
    version,
    diffBase: resolveDiffBase(document, version, params.get('diff'), params.get('base')),
  }
}

export function toViewerDefaults(state: ViewerLinkState): ViewerLinkDefaults {
  return {
    defaultView: state.view,
    defaultFlowId: state.flowId,
    defaultSelectedCardId: state.cardId,
    defaultTargetVersion: state.version,
    defaultBaseVersion: state.diffBase ?? undefined,
    defaultDiffEnabled: state.diffBase !== null,
  }
}

export interface ApplyViewerLinkOptions {
  keepExplicitDiffOff?: boolean
}

export function applyViewerLink(
  href: string,
  state: ViewerLinkState,
  document: FeatureMapDocument,
  options: ApplyViewerLinkOptions = {},
): string {
  const url = new URL(href)
  for (const name of OWNED_PARAMS) url.searchParams.delete(name)
  if (state.flowId !== ALL_FLOWS) url.searchParams.set('flow', state.flowId)
  if (state.cardId) url.searchParams.set('card', state.cardId)
  if (state.view === 'canvas') url.searchParams.set('view', 'canvas')
  if (state.version !== document.meta.currentVersion) url.searchParams.set('v', state.version)
  if (state.diffBase) url.searchParams.set('diff', state.diffBase)
  else if (options.keepExplicitDiffOff) url.searchParams.set('diff', 'off')
  return url.toString()
}

export function isSameLinkState(a: ViewerLinkState, b: ViewerLinkState): boolean {
  return (
    a.flowId === b.flowId &&
    a.cardId === b.cardId &&
    a.view === b.view &&
    a.version === b.version &&
    a.diffBase === b.diffBase
  )
}
