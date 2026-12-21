import type { FeatureMapDocument, Flow } from './schema.js'

export const CURRENT_VERSION_KEYWORD = 'current'

export class VersionResolutionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VersionResolutionError'
  }
}

export function resolveVersionFlows(doc: FeatureMapDocument, version: string): { label: string; flows: Flow[] } {
  if (version === CURRENT_VERSION_KEYWORD) {
    return { label: `current (${doc.meta.currentVersion})`, flows: doc.flows }
  }
  const entry = doc.versions.find((candidate) => candidate.version === version)
  if (!entry) {
    const known = doc.versions.map((candidate) => candidate.version).join(', ') || 'none'
    throw new VersionResolutionError(`version "${version}" is not listed in versions[] (known: ${known}, or "current")`)
  }
  if (!entry.snapshot || typeof entry.snapshot === 'string') {
    throw new VersionResolutionError(`version "${version}" has no snapshot to compare`)
  }
  return { label: version, flows: entry.snapshot.flows }
}
