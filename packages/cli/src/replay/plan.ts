import { listCardLinks, type FeatureMapDocument, type Language } from '@featuremap/schema'
import { ownValue, resolveSettings, type CaptureConfig, type ReplayPlan, type ResolvedSettings } from '../capture/config.js'
import { assertKnown, joinUrl } from '../capture/plan.js'
import { UsageError } from '../io.js'

export interface RecordingPlan {
  id: string
  replay: ReplayPlan
  url: string
  baseUrl: string
  column: string
  language: Language
  settings: ResolvedSettings
}

export interface MissingConnection {
  replayId: string
  from: string
  to: string
}

export function planRecordings(
  document: FeatureMapDocument,
  config: CaptureConfig,
  requested: readonly string[],
  baseUrlOverride: string | undefined,
): RecordingPlan[] {
  const replays = config.replays ?? {}
  const ids = Object.keys(replays)
  if (ids.length === 0) throw new UsageError('featuremap record: add a replay under "replays" in the capture config')
  assertKnown('--replay', requested, ids, 'record')
  const cardIds = document.flows.flatMap(({ cards }) => cards.map(({ id }) => id))

  return ids
    .filter((id) => requested.length === 0 || requested.includes(id))
    .map((id) => {
      const replay = replays[id]!
      assertKnown(`card in replay "${id}"`, replay.steps.map(({ card }) => card), cardIds, 'record')
      const column = document.meta.columns.find(({ key, kind }) => (replay.column ? key === replay.column : kind === 'web'))
      if (!column) throw new UsageError(`featuremap record: replay "${id}" needs a web column in the map`)
      const baseUrl = baseUrlOverride ?? ownValue(config.columns, column.key)?.baseUrl ?? config.baseUrl
      if (!baseUrl) throw new UsageError('featuremap record: pass --base-url <url> or set baseUrl in the capture config')
      return {
        id,
        replay,
        url: joinUrl(baseUrl, replay.path ?? '/'),
        baseUrl,
        column: column.key,
        language: document.meta.lang,
        settings: resolveSettings(config, document.meta, column, replay),
      }
    })
}

export function findMissingConnections(document: FeatureMapDocument, plan: RecordingPlan): MissingConnection[] {
  const edges = listCardLinks(document.flows)
  return plan.replay.steps.flatMap(({ card: to }, index) => {
    const from = plan.replay.steps[index - 1]?.card
    if (from === undefined || from === to) return []
    const isConnected = edges.some(
      (edge) => (edge.from === from && edge.to === to) || (edge.from === to && edge.to === from),
    )
    return isConnected ? [] : [{ replayId: plan.id, from, to }]
  })
}

const LARGEST_TRIM = 40

function trimToEvenVideoSide(side: number, scale: number): number {
  const isEven = (candidate: number) => Math.abs(((candidate * scale) / 2) % 1) < 1e-6
  const trimmed = Array.from({ length: LARGEST_TRIM }, (_, trim) => side - trim).find((candidate) => candidate > 0 && isEven(candidate))
  return trimmed ?? side
}

export function fitToVideo({ viewport, deviceScaleFactor }: ResolvedSettings) {
  const width = trimToEvenVideoSide(viewport.width, deviceScaleFactor)
  const height = trimToEvenVideoSide(viewport.height, deviceScaleFactor)
  return {
    viewport: { width, height },
    size: { width: Math.round(width * deviceScaleFactor), height: Math.round(height * deviceScaleFactor) },
  }
}
