import { findUse, type FeatureMapDocument, type Flow, type Language } from '@featuremap/schema/browser'
import type { ViewerMode } from '../components/TopControlBar'
import { resolveViewerLanguage } from './language'
import {
  getDefaultCompareBaseVersion,
  listComparableBaseVersions,
  listVersionOptions,
  resolveVersionDocumentFlows,
} from './versions'

export const ALL_FLOWS = 'all'

export interface UseRef {
  flowId: string
  useId: string
}

export interface ViewerLinkState {
  flowId: string
  cardId: string | null
  usedAt?: UseRef | null
  view: ViewerMode
  viewInAddress?: 'absent' | 'always'
  version: string
  diffBase: string | null
  story?: readonly string[]
  isStoryOpen?: boolean
  storylineId?: string | null
  storylineStep?: number
  isStorylineOpen?: boolean
  replayId?: string | null
  columnKey?: string | null
  language?: Language
}

export interface ViewerLinkDefaults {
  defaultView: ViewerMode
  opensInSavedView?: boolean
  defaultFlowId: string
  defaultSelectedCardId: string | null
  defaultUsedInFlowId?: string
  defaultUseId?: string
  defaultTargetVersion: string
  defaultBaseVersion: string | undefined
  defaultDiffEnabled: boolean
  defaultStory?: readonly string[]
  defaultStoryOpen?: boolean
  defaultStorylineId?: string
  defaultStorylineStep?: number
  defaultStorylineOpen?: boolean
  defaultReplayId?: string
  defaultColumnKey?: string
  language?: Language
}

const OWNED_PARAMS = [
  'flow',
  'card',
  'usein',
  'use',
  'view',
  'v',
  'diff',
  'version',
  'base',
  'story',
  'storyview',
  'storyline',
  'step',
  'storylineview',
  'replay',
  'column',
] as const
const LANGUAGE_PARAM = 'lang'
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

interface WantedUse {
  flowId?: string | null
  useId?: string | null
}

export function resolveUse(flows: readonly Flow[], cardId: string | null, wanted: WantedUse): UseRef | null {
  const host = flows.find(({ id }) => id === wanted.flowId)
  const use = host && wanted.useId ? findUse(host, wanted.useId) : undefined
  const source = use && flows.find(({ id }) => id === use.flow)
  return host && use && source?.cards.some(({ id }) => id === cardId) ? { flowId: host.id, useId: use.id } : null
}

function resolveVersionUse(document: FeatureMapDocument, versions: ReadonlyArray<string | null>, cardId: string | null, wanted: WantedUse): UseRef | null {
  if (!wanted.useId) return null
  return versions.reduce<UseRef | null>(
    (found, version) => found ?? (version === null ? null : resolveUse(resolveVersionDocumentFlows(document, version).flows, cardId, wanted)),
    null,
  )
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

type StorylineLink = Pick<ViewerLinkState, 'storylineId' | 'storylineStep' | 'isStorylineOpen'>

function resolveStoryline(document: FeatureMapDocument, params: URLSearchParams, cardId: string | null): StorylineLink {
  const storyline = document.stories?.find(({ id }) => id === params.get('storyline'))
  if (!storyline) return {}
  const step = Number(params.get('step'))
  return {
    storylineId: storyline.id,
    ...(cardId !== null && storyline.steps[step - 1]?.card === cardId ? { storylineStep: step } : {}),
    ...(params.get('storylineview') === '1' ? { isStorylineOpen: true } : {}),
  }
}

export interface ParseViewerLinkOptions {
  defaultView?: ViewerMode
  savedLanguage?: string | null
}

function impliedView(isReplaying: boolean, defaultView: ViewerMode = 'canvas'): ViewerMode {
  return isReplaying ? 'canvas' : defaultView
}

function resolveLanguage(document: FeatureMapDocument, wanted: ReadonlyArray<string | null>): Pick<ViewerLinkState, 'language'> {
  const { choices } = resolveViewerLanguage(document, null)
  if (choices.length === 0) return {}
  return { language: resolveViewerLanguage(document, wanted.find((language) => choices.some((choice) => choice === language))).language }
}

export function parseViewerLink(
  search: string,
  document: FeatureMapDocument,
  { defaultView, savedLanguage = null }: ParseViewerLinkOptions = {},
): ViewerLinkState {
  const params = new URLSearchParams(search)
  const requestedFlow = params.get('flow')
  const flowId =
    requestedFlow && document.flows.some((flow) => flow.id === requestedFlow) ? requestedFlow : ALL_FLOWS
  const version = resolveVersion(document, params.get('v') ?? params.get('version'))
  const diffBase = resolveDiffBase(document, version, params.get('diff'), params.get('base'))
  const story = resolveStoryIds(document, params.getAll('story'), [version, diffBase])
  const replayId = document.replays?.find(({ id }) => id === params.get('replay'))?.id
  const cardId = resolveCardId(document, params.get('card'))
  const storyline = replayId === undefined ? resolveStoryline(document, params, cardId) : {}
  const usedAt = storyline.storylineId ? null : resolveVersionUse(document, [version, diffBase], cardId, { flowId: params.get('usein'), useId: params.get('use') })
  const columnKey = document.meta.columns.find(({ key }) => key === params.get('column'))?.key
  const requestedView = VIEWS.find((view) => view === params.get('view'))
  const isViewAbsent = requestedView === undefined && replayId === undefined && defaultView === undefined
  return {
    flowId: storyline.storylineId ? ALL_FLOWS : flowId,
    cardId,
    ...(usedAt ? { usedAt } : {}),
    view: requestedView ?? impliedView(replayId !== undefined, defaultView),
    ...(isViewAbsent ? { viewInAddress: 'absent' as const } : {}),
    version,
    diffBase,
    ...(story.length > 0 ? { story, isStoryOpen: params.get('storyview') === '1' } : {}),
    ...storyline,
    ...(replayId !== undefined ? { replayId } : {}),
    ...(columnKey !== undefined ? { columnKey } : {}),
    ...resolveLanguage(document, [params.get(LANGUAGE_PARAM), savedLanguage]),
  }
}

export function toViewerDefaults(state: ViewerLinkState): ViewerLinkDefaults {
  return {
    defaultView: state.view,
    ...(state.viewInAddress === 'absent' ? { opensInSavedView: true } : {}),
    defaultFlowId: state.flowId,
    defaultSelectedCardId: state.cardId,
    ...(state.usedAt ? { defaultUsedInFlowId: state.usedAt.flowId, defaultUseId: state.usedAt.useId } : {}),
    defaultTargetVersion: state.version,
    defaultBaseVersion: state.diffBase ?? undefined,
    defaultDiffEnabled: state.diffBase !== null,
    ...(state.story ? { defaultStory: state.story, defaultStoryOpen: state.isStoryOpen ?? false } : {}),
    ...(state.storylineId ? { defaultStorylineId: state.storylineId } : {}),
    ...(state.storylineStep ? { defaultStorylineStep: state.storylineStep } : {}),
    ...(state.isStorylineOpen ? { defaultStorylineOpen: true } : {}),
    ...(state.replayId ? { defaultReplayId: state.replayId } : {}),
    ...(state.columnKey ? { defaultColumnKey: state.columnKey } : {}),
    ...(state.language ? { language: state.language } : {}),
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
  if (state.cardId && state.usedAt) {
    url.searchParams.set('usein', state.usedAt.flowId)
    url.searchParams.set('use', state.usedAt.useId)
  }
  if (state.viewInAddress === 'always' || state.view !== impliedView(Boolean(state.replayId), options.defaultView)) url.searchParams.set('view', state.view)
  const story = state.story ?? []
  const isMadeToShare = story.length > 0 || Boolean(state.storylineId && state.isStorylineOpen)
  if (state.version !== document.meta.currentVersion || isMadeToShare) url.searchParams.set('v', state.version)
  if (state.diffBase) url.searchParams.set('diff', state.diffBase)
  else if (options.keepExplicitDiffOff) url.searchParams.set('diff', 'off')
  for (const cardId of story) url.searchParams.append('story', cardId)
  if (story.length > 0 && state.isStoryOpen) url.searchParams.set('storyview', '1')
  if (state.storylineId) {
    url.searchParams.set('storyline', state.storylineId)
    if (state.cardId && state.storylineStep) url.searchParams.set('step', String(state.storylineStep))
    if (state.isStorylineOpen) url.searchParams.set('storylineview', '1')
  }
  if (state.replayId) url.searchParams.set('replay', state.replayId)
  if (state.columnKey) url.searchParams.set('column', state.columnKey)
  if (state.language) url.searchParams.set(LANGUAGE_PARAM, state.language)
  return url.toString()
}

export function isSameLinkState(a: ViewerLinkState, b: ViewerLinkState): boolean {
  return (
    a.flowId === b.flowId &&
    a.cardId === b.cardId &&
    a.usedAt?.flowId === b.usedAt?.flowId &&
    a.usedAt?.useId === b.usedAt?.useId &&
    a.view === b.view &&
    a.version === b.version &&
    a.diffBase === b.diffBase &&
    (a.story ?? []).join('\u0000') === (b.story ?? []).join('\u0000') &&
    (a.isStoryOpen ?? false) === (b.isStoryOpen ?? false) &&
    (a.storylineId ?? null) === (b.storylineId ?? null) &&
    (a.storylineStep ?? null) === (b.storylineStep ?? null) &&
    (a.isStorylineOpen ?? false) === (b.isStorylineOpen ?? false) &&
    (a.replayId ?? null) === (b.replayId ?? null) &&
    (a.columnKey ?? null) === (b.columnKey ?? null) &&
    a.language === b.language
  )
}
