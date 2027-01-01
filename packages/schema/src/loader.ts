import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { ZodType } from 'zod'
import { ChecksFileSchema } from './checks-schema.js'
import { mergeChecks, type Checks, type NamedChecksFile } from './checks.js'
import { FeatureMapValidationError, type ValidationIssue } from './errors.js'
import {
  checkLanguageFolders,
  findUnknownTargets,
  LOCALES_DIR_NAME,
  toLanguage,
  type LocaleFile,
} from './locale-files.js'
import { LANGUAGES } from './fields.js'
import { mergeLocaleFiles, withTranslations } from './locales.js'
import {
  FeatureMapConfigSchema,
  FeatureMapDocumentSchema,
  FlowFileSchema,
  LocaleFileSchema,
  ReplayFileSchema,
  SnapshotFileSchema,
  StoryFileSchema,
  type FeatureMapDocument,
  type Flow,
  type VersionEntry,
} from './schema.js'
import { parseFeatureMap, parseWith } from './validate.js'

export const CONFIG_FILE_NAME = 'featuremap.config.json'
export const FLOWS_DIR_NAME = 'flows'
export const VERSIONS_DIR_NAME = 'versions'
export const REPLAYS_DIR_NAME = 'replays'
export const STORIES_DIR_NAME = 'stories'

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

async function readFolder<T extends { $schema?: string | undefined }>(
  root: string,
  folder: string,
  schema: ZodType<T>,
  issues: ValidationIssue[],
): Promise<Array<{ file: string; content: Omit<T, '$schema'> }>> {
  const loaded: Array<{ file: string; content: Omit<T, '$schema'> }> = []
  for (const name of await listJsonFiles(path.join(root, folder))) {
    const displayName = `${folder}/${name}`
    const json = await readJson(path.join(root, folder, name), displayName)
    if (!json.ok) {
      issues.push(json.issue)
      continue
    }
    const parsed = parseWith(schema, json.value, displayName)
    if (!parsed.ok) {
      issues.push(...parsed.issues)
      continue
    }
    const { $schema: _ignored, ...content } = parsed.value
    loaded.push({ file: displayName, content })
  }
  return loaded
}

async function loadFolder<T extends { $schema?: string | undefined }>(
  root: string,
  folder: string,
  schema: ZodType<T>,
  issues: ValidationIssue[],
): Promise<Array<Omit<T, '$schema'>>> {
  return (await readFolder(root, folder, schema, issues)).map(({ content }) => content)
}

async function loadLocaleFolders(root: string, document: FeatureMapDocument): Promise<LocaleFile[]> {
  const entries = await readdir(path.join(root, LOCALES_DIR_NAME), { withFileTypes: true }).catch(() => [])
  const issues: ValidationIssue[] = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map(({ name }) => ({ path: '', message: `translations belong in a folder of their language, such as ${LOCALES_DIR_NAME}/en/`, file: `${LOCALES_DIR_NAME}/${name}` }))
  const folders = entries.filter((entry) => entry.isDirectory()).map(({ name }) => name).sort()
  issues.push(...checkLanguageFolders(folders, document))

  const files: LocaleFile[] = []
  for (const language of folders.flatMap((name) => toLanguage(name) ?? [])) {
    for (const { file, content } of await readFolder(root, `${LOCALES_DIR_NAME}/${language}`, LocaleFileSchema, issues)) {
      files.push({ language, file, absolute: path.join(root, file), place: [], content })
    }
  }
  if (issues.length > 0) throw new FeatureMapValidationError(issues)
  return files
}

export interface MapSource {
  document: FeatureMapDocument
  localeFiles: LocaleFile[]
}

async function loadDirectory(target: ResolvedTarget): Promise<MapSource> {
  const issues: ValidationIssue[] = []

  const configJson = await readJson(target.entry, CONFIG_FILE_NAME)
  if (!configJson.ok) throw new FeatureMapValidationError([configJson.issue])
  const config = parseWith(FeatureMapConfigSchema, configJson.value, CONFIG_FILE_NAME)
  if (!config.ok) throw new FeatureMapValidationError(config.issues)

  const flows = await loadFolder(target.root, FLOWS_DIR_NAME, FlowFileSchema, issues)
  const replays = await loadFolder(target.root, REPLAYS_DIR_NAME, ReplayFileSchema, issues)
  const stories = await loadFolder(target.root, STORIES_DIR_NAME, StoryFileSchema, issues)
  const versions = await resolveSnapshots(target.root, config.value.versions, issues)
  if (issues.length > 0) throw new FeatureMapValidationError(issues)

  const { versions: _rawVersions, ...rest } = config.value
  const document = parseFeatureMap({
    ...rest,
    versions,
    flows,
    ...(replays.length > 0 ? { replays } : {}),
    ...(stories.length > 0 ? { stories } : {}),
  })
  return { document, localeFiles: await loadLocaleFolders(target.root, document) }
}

async function loadFile(target: ResolvedTarget): Promise<MapSource> {
  const displayName = path.basename(target.entry)
  const json = await readJson(target.entry, displayName)
  if (!json.ok) throw new FeatureMapValidationError([json.issue])

  const shape = parseWith(FeatureMapDocumentSchema, json.value, displayName)
  if (!shape.ok) throw new FeatureMapValidationError(shape.issues)

  const issues: ValidationIssue[] = []
  const versions = await resolveSnapshots(target.root, shape.value.versions, issues)
  if (issues.length > 0) throw new FeatureMapValidationError(issues)
  const { locales = {}, ...content } = shape.value
  const document = parseFeatureMap({ ...content, versions })
  const localeFiles = LANGUAGES.flatMap((language): LocaleFile[] => {
    const locale = locales[language]
    return locale ? [{ language, file: displayName, absolute: target.entry, place: [LOCALES_DIR_NAME, language], content: locale }] : []
  })
  const unusable = localeFiles.flatMap(({ language }) => checkLanguageFolders([language], document))
  if (unusable.length > 0) {
    throw new FeatureMapValidationError(unusable.map(({ message }) => ({ path: `${LOCALES_DIR_NAME}.${document.meta.lang}`, message, file: displayName })))
  }
  return { document, localeFiles }
}

export async function loadMapSource(targetPath: string): Promise<MapSource> {
  const target = await resolveTarget(targetPath)
  return target.kind === 'directory' ? loadDirectory(target) : loadFile(target)
}

export function toFeatureMap({ document, localeFiles }: MapSource): FeatureMapDocument {
  if (localeFiles.length === 0) return document
  const { locales, issues } = mergeLocaleFiles(localeFiles)
  const found = [...findUnknownTargets(localeFiles, document), ...issues]
  if (found.length > 0) throw new FeatureMapValidationError(found)
  return withTranslations(document, locales)
}

export async function loadFeatureMap(targetPath: string): Promise<FeatureMapDocument> {
  return toFeatureMap(await loadMapSource(targetPath))
}

export async function loadChecks(files: readonly string[], doc: FeatureMapDocument, cwd: string): Promise<Checks> {
  const nameByPath = new Map(files.map((file) => [path.resolve(cwd, file), file]))
  const issues: ValidationIssue[] = []
  const loaded: NamedChecksFile[] = []
  for (const [absolute, file] of nameByPath) {
    const json = await readJson(absolute, file)
    if (!json.ok) {
      issues.push(json.issue)
      continue
    }
    const parsed = parseWith(ChecksFileSchema, json.value, file)
    if (parsed.ok) loaded.push({ file, content: parsed.value })
    else issues.push(...parsed.issues)
  }
  if (issues.length > 0) throw new FeatureMapValidationError(issues)

  const merged = mergeChecks(loaded, doc)
  if (!merged.ok) throw new FeatureMapValidationError(merged.issues)
  return merged.value
}
