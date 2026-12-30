import {
  CURRENT_VERSION_KEYWORD,
  diffFeatureMaps,
  localizeDiff,
  resolveVersionFlows,
  type Card,
  type CardChange,
  type DiffSummary,
  type EdgeChange,
  type FeatureMapDiff,
  type FeatureMapDocument,
  type Flow,
  type FlowChange,
  type FlowUse,
  type LocalizedEdge,
  type UseChange,
  type VersionEntry,
} from '@featuremap/schema/browser'

export interface VersionOption {
  version: string
  releasedAt?: string
  title?: string
  summary?: string
  isCurrent: boolean
  hasSnapshot: boolean
}

export interface VersionViewModel {
  targetVersion: string
  targetLabel: string
  baseVersion: string | null
  baseLabel: string | null
  isDiffEnabled: boolean
  targetFlows: Flow[]
  baseFlows: Flow[]
  diff: FeatureMapDiff | null
  diffSummary: DiffSummary
  flowChangesById: ReadonlyMap<string, FlowChange>
  cardChangesByKey: ReadonlyMap<string, CardChange>
  edgeChangesByKey: ReadonlyMap<string, EdgeChange>
  baseCardsByKey: ReadonlyMap<string, Card>
  removedCardsByFlow: ReadonlyMap<string, Card[]>
  useChangesByKey: ReadonlyMap<string, UseChange>
  removedUsesByFlow: ReadonlyMap<string, FlowUse[]>
}

const EMPTY_SUMMARY: DiffSummary = {
  flows: { added: 0, removed: 0, changed: 0 },
  cards: { added: 0, removed: 0, changed: 0 },
  edges: { added: 0, removed: 0, changed: 0 },
}

export function cardKey(flowId: string, cardId: string): string {
  return `${flowId}\u0000${cardId}`
}

export function edgeDiffKey(flowId: string, from: string, to: string, label?: string): string {
  return `${flowId}\u0000${from}\u0000${to}\u0000${label ?? ''}`
}

export function edgeKeyIn(flowId: string, { from, to, label, sourceLabel = label }: LocalizedEdge): string {
  return edgeDiffKey(flowId, from, to, sourceLabel)
}

function hasObjectSnapshot(entry: VersionEntry | undefined): boolean {
  return Boolean(entry?.snapshot && typeof entry.snapshot === 'object')
}

export function listVersionOptions(doc: FeatureMapDocument): VersionOption[] {
  const fromDoc = [...doc.versions].reverse().map<VersionOption>((entry) => {
    const isCurrent = entry.version === doc.meta.currentVersion
    return {
      version: entry.version,
      ...(entry.releasedAt !== undefined ? { releasedAt: entry.releasedAt } : {}),
      ...(entry.title !== undefined ? { title: entry.title } : {}),
      ...(entry.summary !== undefined ? { summary: entry.summary } : {}),
      isCurrent,
      hasSnapshot: isCurrent || hasObjectSnapshot(entry),
    }
  })

  if (fromDoc.some((option) => option.isCurrent)) {
    return fromDoc
  }

  return [
    {
      version: doc.meta.currentVersion,
      isCurrent: true,
      hasSnapshot: true,
    },
    ...fromDoc,
  ]
}

export function listComparableBaseVersions(
  doc: FeatureMapDocument,
  targetVersion: string,
): VersionOption[] {
  return listVersionOptions(doc).filter(
    (option) => option.hasSnapshot && option.version !== targetVersion,
  )
}

export function resolveVersionDocumentFlows(
  doc: FeatureMapDocument,
  version: string,
): { label: string; flows: Flow[] } {
  const entry = doc.versions.find((candidate) => candidate.version === version)
  if (version === doc.meta.currentVersion && !hasObjectSnapshot(entry)) {
    return resolveVersionFlows(doc, CURRENT_VERSION_KEYWORD)
  }
  return resolveVersionFlows(doc, version)
}

export function getDefaultCompareBaseVersion(
  doc: FeatureMapDocument,
  targetVersion: string,
): string | null {
  const options = listVersionOptions(doc)
  const targetIndex = options.findIndex((option) => option.version === targetVersion)
  const earlierCandidates = targetIndex >= 0 ? options.slice(targetIndex + 1) : options
  const earlierSnapshot = earlierCandidates.find(
    (option) => option.hasSnapshot && option.version !== targetVersion,
  )
  if (earlierSnapshot) return earlierSnapshot.version
  return listComparableBaseVersions(doc, targetVersion)[0]?.version ?? null
}

function safeResolveFlows(
  doc: FeatureMapDocument,
  version: string | null,
): { label: string; flows: Flow[] } | null {
  if (!version) return null
  try {
    return resolveVersionDocumentFlows(doc, version)
  } catch {
    return null
  }
}

export function buildVersionViewModel(
  doc: FeatureMapDocument,
  requestedTargetVersion: string,
  requestedBaseVersion: string | null,
  isDiffEnabled: boolean,
  source: FeatureMapDocument = doc,
): VersionViewModel {
  const targetOption = listVersionOptions(doc).find(
    (option) => option.version === requestedTargetVersion && option.hasSnapshot,
  )
  const targetVersion = targetOption?.version ?? doc.meta.currentVersion
  const targetResolved = resolveVersionDocumentFlows(doc, targetVersion)

  const candidateBase =
    requestedBaseVersion && requestedBaseVersion !== targetVersion
      ? requestedBaseVersion
      : getDefaultCompareBaseVersion(doc, targetVersion)
  const baseResolved = isDiffEnabled ? safeResolveFlows(doc, candidateBase) : null

  const baseFlows = baseResolved?.flows ?? []
  const sourceVersions = {
    before: (baseResolved && safeResolveFlows(source, candidateBase)?.flows) ?? [],
    after: resolveVersionDocumentFlows(source, targetVersion).flows,
  }
  const sourceDiff = baseResolved ? diffFeatureMaps({ flows: sourceVersions.before }, { flows: sourceVersions.after }) : null
  const diff =
    sourceDiff && source !== doc ? localizeDiff(sourceDiff, sourceVersions, { before: baseFlows, after: targetResolved.flows }) : sourceDiff

  const flowChangesById = new Map<string, FlowChange>()
  const cardChangesByKey = new Map<string, CardChange>()
  const edgeChangesByKey = new Map<string, EdgeChange>()
  const baseCardsByKey = new Map<string, Card>()
  const removedCardsByFlow = new Map<string, Card[]>()
  const useChangesByKey = new Map<string, UseChange>()
  const removedUsesByFlow = new Map<string, FlowUse[]>()

  for (const flow of baseFlows) {
    for (const card of flow.cards) {
      baseCardsByKey.set(cardKey(flow.id, card.id), card)
    }
  }

  if (diff) {
    for (const flowChange of diff.flows) {
      flowChangesById.set(flowChange.id, flowChange)
      for (const change of flowChange.cards) {
        cardChangesByKey.set(cardKey(change.flowId, change.id), change)
        if (change.type === 'removed' && change.card) {
          const list = removedCardsByFlow.get(change.flowId) ?? []
          list.push(change.card)
          removedCardsByFlow.set(change.flowId, list)
        }
      }
      for (const change of flowChange.uses ?? []) {
        useChangesByKey.set(cardKey(flowChange.id, change.id), change)
        if (change.type === 'removed' && change.before) {
          removedUsesByFlow.set(flowChange.id, [...(removedUsesByFlow.get(flowChange.id) ?? []), change.before])
        }
      }
      for (const edge of flowChange.edges) {
        edgeChangesByKey.set(edgeKeyIn(flowChange.id, edge.after ?? edge.before ?? edge), edge)
      }
    }
  }

  return {
    targetVersion,
    targetLabel: targetResolved.label,
    baseVersion: baseResolved ? (candidateBase ?? null) : null,
    baseLabel: baseResolved?.label ?? null,
    isDiffEnabled: Boolean(diff),
    targetFlows: targetResolved.flows,
    baseFlows,
    diff,
    diffSummary: diff?.summary ?? EMPTY_SUMMARY,
    flowChangesById,
    cardChangesByKey,
    edgeChangesByKey,
    baseCardsByKey,
    removedCardsByFlow,
    useChangesByKey,
    removedUsesByFlow,
  }
}
