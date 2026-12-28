import type { FeatureMapDocument } from '@featuremap/schema/browser'
import type { ViewerMode } from '../components/TopControlBar'
import {
  getDefaultCompareBaseVersion,
  listComparableBaseVersions,
  listVersionOptions,
  resolveVersionDocumentFlows,
} from './versions'

export const ALL_FLOWS = 'all'

export interface ViewerLinkState {
  flowId: string
  cardId: string | null
  view: ViewerMode
  version: string
  diffBase: string | null
  story?: readonly string[]
  isStoryOpen?: boolean
  replayId?: string | null
  columnKey?: string | null
}

export interface ViewerLinkDefaults {
  defaultView: ViewerMode
  defaultFlowId: string
  defaultSelectedCardId: string | null
  defaultTargetVersion: string
  defaultBaseVersion: string | undefined
  defaultDiffEnabled: boolean
  defaultStory?: readonly string[]
  defaultStoryOpen?: boolean
  defaultReplayId?: string
  defaultColumnKey?: string
}

const OWNED_PARAMS = ['flow', 'card', 'view', 'v', 'diff', 'version', 'base', 'story', 'storyview', 'replay', 'column'] as const
const VIEWS: readonly ViewerMode[] = ['canvas', 'list']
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

function resolveStoryIds(
  document: FeatureMapDocument,
  requested: readonly string[],
  versions: ReadonlyArray<string | null>,
): string[] {
  if (requested.length === 0) return []
  const known = new Set(
    versions.flatMap((version) =>
      version === null
        ? []
        : resolveVersionDocumentFlows(document, version).flows.flatMap((flow) => flow.cards.map((card) => card.id)),
    ),
  )
  return [...new Set(requested)].filter((id) => known.has(id))
}

export interface ParseViewerLinkOptions {
  defaultView?: ViewerMode
}

function impliedView(isReplaying: boolean, defaultView: ViewerMode = 'canvas'): ViewerMode {
  return isReplaying ? 'canvas' : defaultView
}

export function parseViewerLink(
  search: string,
  document: FeatureMapDocument,
  { defaultView }: ParseViewerLinkOptions = {},
): ViewerLinkState {
  const params = new URLSearchParams(search)
  const requestedFlow = params.get('flow')
  const flowId =
    requestedFlow && document.flows.some((flow) => flow.id === requestedFlow) ? requestedFlow : ALL_FLOWS
  const version = resolveVersion(document, params.get('v') ?? params.get('version'))
  const diffBase = resolveDiffBase(document, version, params.get('diff'), params.get('base'))
  const story = resolveStoryIds(document, params.getAll('story'), [version, diffBase])
  const replayId = document.replays?.find(({ id }) => id === params.get('replay'))?.id
  const columnKey = document.meta.columns.find(({ key }) => key === params.get('column'))?.key
  const requestedView = VIEWS.find((view) => view === params.get('view'))
  return {
    flowId,
    cardId: resolveCardId(document, params.get('card')),
    view: requestedView ?? impliedView(replayId !== undefined, defaultView),
    version,
    diffBase,
    ...(story.length > 0 ? { story, isStoryOpen: params.get('storyview') === '1' } : {}),
    ...(replayId !== undefined ? { replayId } : {}),
    ...(columnKey !== undefined ? { columnKey } : {}),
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
    ...(state.story ? { defaultStory: state.story, defaultStoryOpen: state.isStoryOpen ?? false } : {}),
    ...(state.replayId ? { defaultReplayId: state.replayId } : {}),
    ...(state.columnKey ? { defaultColumnKey: state.columnKey } : {}),
  }
}

export interface ApplyViewerLinkOptions {
  keepExplicitDiffOff?: boolean
  defaultView?: ViewerMode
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
  if (state.view !== impliedView(Boolean(state.replayId), options.defaultView)) url.searchParams.set('view', state.view)
  const story = state.story ?? []
  if (state.version !== document.meta.currentVersion || story.length > 0) url.searchParams.set('v', state.version)
  if (state.diffBase) url.searchParams.set('diff', state.diffBase)
  else if (options.keepExplicitDiffOff) url.searchParams.set('diff', 'off')
  for (const cardId of story) url.searchParams.append('story', cardId)
  if (story.length > 0 && state.isStoryOpen) url.searchParams.set('storyview', '1')
  if (state.replayId) url.searchParams.set('replay', state.replayId)
  if (state.columnKey) url.searchParams.set('column', state.columnKey)
  return url.toString()
}

export function isSameLinkState(a: ViewerLinkState, b: ViewerLinkState): boolean {
  return (
    a.flowId === b.flowId &&
    a.cardId === b.cardId &&
    a.view === b.view &&
    a.version === b.version &&
    a.diffBase === b.diffBase &&
    (a.story ?? []).join('\u0000') === (b.story ?? []).join('\u0000') &&
    (a.isStoryOpen ?? false) === (b.isStoryOpen ?? false) &&
    (a.replayId ?? null) === (b.replayId ?? null) &&
    (a.columnKey ?? null) === (b.columnKey ?? null)
  )
}
