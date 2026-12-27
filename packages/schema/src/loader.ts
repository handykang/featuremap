import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { FeatureMapValidationError, type ValidationIssue } from './errors.js'
import {
  FeatureMapConfigSchema,
  FeatureMapDocumentSchema,
  FlowFileSchema,
  ReplayFileSchema,
  SnapshotFileSchema,
  type FeatureMapDocument,
  type Flow,
  type Replay,
  type VersionEntry,
} from './schema.js'
import { parseFeatureMap, parseWith } from './validate.js'

export const CONFIG_FILE_NAME = 'featuremap.config.json'
export const FLOWS_DIR_NAME = 'flows'
export const VERSIONS_DIR_NAME = 'versions'
export const REPLAYS_DIR_NAME = 'replays'

export type TargetKind = 'file' | 'directory'

export interface ResolvedTarget {
  kind: TargetKind
  root: string
  entry: string
}

export async function resolveTarget(targetPath: string): Promise<ResolvedTarget> {
  const absolute = path.resolve(targetPath)
  let info
  try {
    info = await stat(absolute)
  } catch {
    throw new FeatureMapValidationError([{ path: '', message: 'path does not exist', file: targetPath }])
  }
  if (info.isDirectory()) {
    return { kind: 'directory', root: absolute, entry: path.join(absolute, CONFIG_FILE_NAME) }
  }
  return { kind: 'file', root: path.dirname(absolute), entry: absolute }
}

async function readJson(file: string, displayName: string): Promise<{ ok: true; value: unknown } | { ok: false; issue: ValidationIssue }> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return { ok: false, issue: { path: '', message: 'file not found or unreadable', file: displayName } }
  }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'invalid JSON'
    return { ok: false, issue: { path: '', message: `invalid JSON: ${reason}`, file: displayName } }
  }
}

async function listJsonFiles(dir: string): Promise<string[]> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return []
  }
  return names.filter((name) => name.endsWith('.json')).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}

function toPosix(file: string): string {
  return file.split(path.sep).join('/')
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

async function loadSnapshotFile(
  root: string,
  entry: VersionEntry,
  reference: string,
  issues: ValidationIssue[],
): Promise<Flow[] | null> {
  const absolute = path.resolve(root, reference)
  if (!isInside(root, absolute)) {
    issues.push({ path: `versions[${entry.version}].snapshot`, message: 'snapshot path must stay inside the featuremap directory' })
    return null
  }
  const displayName = toPosix(path.relative(root, absolute))
  const json = await readJson(absolute, displayName)
  if (!json.ok) {
    issues.push(json.issue)
    return null
  }
  const parsed = parseWith(SnapshotFileSchema, json.value, displayName)
  if (!parsed.ok) {
    issues.push(...parsed.issues)
    return null
  }
  if (parsed.value.version !== entry.version) {
    issues.push({
      path: 'version',
      message: `snapshot declares version "${parsed.value.version}" but is referenced as "${entry.version}"`,
      file: displayName,
    })
    return null
  }
  return parsed.value.flows
}

async function resolveSnapshots(
  root: string,
  versions: VersionEntry[],
  issues: ValidationIssue[],
): Promise<VersionEntry[]> {
  const referenced = new Set<string>()
  const resolved: VersionEntry[] = []

  for (const entry of versions) {
    const reference =
      typeof entry.snapshot === 'string'
        ? entry.snapshot
        : entry.snapshot === undefined
          ? await discoverSnapshotReference(root, entry.version)
          : null

    if (reference === null) {
      resolved.push(entry)
      continue
    }
    referenced.add(path.resolve(root, reference))
    const flows = await loadSnapshotFile(root, entry, reference, issues)
    resolved.push(flows ? { ...entry, snapshot: { flows } } : entry)
  }

  for (const name of await listJsonFiles(path.join(root, VERSIONS_DIR_NAME))) {
    const absolute = path.join(root, VERSIONS_DIR_NAME, name)
    if (!referenced.has(absolute)) {
      issues.push({
        path: '',
        message: 'snapshot file does not belong to any entry of versions[]',
        file: `${VERSIONS_DIR_NAME}/${name}`,
      })
    }
  }
  return resolved
}

async function discoverSnapshotReference(root: string, version: string): Promise<string | null> {
  const reference = `${VERSIONS_DIR_NAME}/${version}.json`
  try {
    await stat(path.join(root, reference))
    return reference
  } catch {
    return null
  }
}

async function loadReplays(root: string, issues: ValidationIssue[]): Promise<Replay[]> {
  const replays: Replay[] = []
  for (const name of await listJsonFiles(path.join(root, REPLAYS_DIR_NAME))) {
    const displayName = `${REPLAYS_DIR_NAME}/${name}`
    const json = await readJson(path.join(root, REPLAYS_DIR_NAME, name), displayName)
    if (!json.ok) {
      issues.push(json.issue)
      continue
    }
    const parsed = parseWith(ReplayFileSchema, json.value, displayName)
    if (!parsed.ok) {
      issues.push(...parsed.issues)
      continue
    }
    const { $schema: _ignored, ...replay } = parsed.value
    replays.push(replay)
  }
  return replays
}

async function loadDirectory(target: ResolvedTarget): Promise<FeatureMapDocument> {
  const issues: ValidationIssue[] = []

  const configJson = await readJson(target.entry, CONFIG_FILE_NAME)
  if (!configJson.ok) throw new FeatureMapValidationError([configJson.issue])
  const config = parseWith(FeatureMapConfigSchema, configJson.value, CONFIG_FILE_NAME)
  if (!config.ok) throw new FeatureMapValidationError(config.issues)

  const flows: Flow[] = []
  for (const name of await listJsonFiles(path.join(target.root, FLOWS_DIR_NAME))) {
    const displayName = `${FLOWS_DIR_NAME}/${name}`
    const json = await readJson(path.join(target.root, FLOWS_DIR_NAME, name), displayName)
    if (!json.ok) {
      issues.push(json.issue)
      continue
    }
    const parsed = parseWith(FlowFileSchema, json.value, displayName)
    if (!parsed.ok) {
      issues.push(...parsed.issues)
      continue
    }
    const { $schema: _ignored, ...flow } = parsed.value
    flows.push(flow)
  }

  const replays = await loadReplays(target.root, issues)
  const versions = await resolveSnapshots(target.root, config.value.versions, issues)
  if (issues.length > 0) throw new FeatureMapValidationError(issues)

  const { versions: _rawVersions, ...rest } = config.value
  return parseFeatureMap({ ...rest, versions, flows, ...(replays.length > 0 ? { replays } : {}) })
}

async function loadFile(target: ResolvedTarget): Promise<FeatureMapDocument> {
  const displayName = path.basename(target.entry)
  const json = await readJson(target.entry, displayName)
  if (!json.ok) throw new FeatureMapValidationError([json.issue])

  const shape = parseWith(FeatureMapDocumentSchema, json.value, displayName)
  if (!shape.ok) throw new FeatureMapValidationError(shape.issues)

  const issues: ValidationIssue[] = []
  const versions = await resolveSnapshots(target.root, shape.value.versions, issues)
  if (issues.length > 0) throw new FeatureMapValidationError(issues)
  return parseFeatureMap({ ...shape.value, versions })
}

export async function loadFeatureMap(targetPath: string): Promise<FeatureMapDocument> {
  const target = await resolveTarget(targetPath)
  return target.kind === 'directory' ? loadDirectory(target) : loadFile(target)
}
