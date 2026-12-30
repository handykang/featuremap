import {
  FeatureMapConfigSchema,
  FlowFileSchema,
  LANGUAGES,
  LocaleFileSchema,
  mergeLocaleFiles,
  parseWith,
  ReplayFileSchema,
  safeParseFeatureMap,
  SnapshotFileSchema,
  StoryFileSchema,
  type FeatureMapDocument,
  type Flow,
  type Replay,
  type Story,
  type ValidationIssue,
  type TranslatedFile,
  type VersionEntry,
} from '@featuremap/schema/browser'

export interface UploadedJsonFile {
  name: string
  content: string
}

export type DatasetParseResult =
  | { ok: true; document: FeatureMapDocument; sourceLabel: string }
  | { ok: false; issues: ValidationIssue[] }

function parseJsonText(file: UploadedJsonFile): { ok: true; value: unknown } | { ok: false; issue: ValidationIssue } {
  try {
    return { ok: true, value: JSON.parse(file.content) }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'invalid JSON'
    return { ok: false, issue: { path: '', message: `invalid JSON: ${reason}`, file: file.name } }
  }
}

function fileBasename(name: string): string {
  const parts = name.split(/[\\/]/)
  return parts.at(-1) ?? name
}

function parseSingleFile(file: UploadedJsonFile): DatasetParseResult {
  const json = parseJsonText(file)
  if (!json.ok) return { ok: false, issues: [json.issue] }

  const parsed = safeParseFeatureMap(json.value)
  if (!parsed.ok) {
    return {
      ok: false,
      issues: parsed.issues.map((issue) => ({ ...issue, file: issue.file ?? file.name })),
    }
  }
  return { ok: true, document: parsed.value, sourceLabel: fileBasename(file.name) }
}

function languageFolderOf(name: string) {
  const folder = name.split(/[\\/]/).at(-2)
  return LANGUAGES.find((language) => language === folder)
}

function parseTranslationFile(file: UploadedJsonFile, value: unknown): { ok: true; value: TranslatedFile } | { ok: false; issues: ValidationIssue[] } | null {
  const language = languageFolderOf(file.name)
  const parsed = parseWith(LocaleFileSchema, value, file.name)
  if (!parsed.ok) return language ? parsed : null
  if (!language) {
    const message = `cannot tell the language of this translation, because the browser gives only file names; move the text into "locales" of a map in one file`
    return { ok: false, issues: [{ path: '', message, file: file.name }] }
  }
  const { $schema: _ignored, ...content } = parsed.value
  return { ok: true, value: { language, file: file.name, content } }
}

function isConfigFile(file: UploadedJsonFile): boolean {
  return fileBasename(file.name) === 'featuremap.config.json'
}

function matchSnapshotReference(entry: VersionEntry, snapshotFiles: ReadonlyMap<string, Flow[]>): Flow[] | null {
  if (snapshotFiles.has(entry.version)) {
    return snapshotFiles.get(entry.version) ?? null
  }
  if (typeof entry.snapshot === 'string') {
    const refBase = fileBasename(entry.snapshot).replace(/\.json$/i, '')
    return snapshotFiles.get(refBase) ?? null
  }
  return null
}

function parseMultiFiles(files: UploadedJsonFile[]): DatasetParseResult {
  const configFile = files.find(isConfigFile)
  if (!configFile) {
    return {
      ok: false,
      issues: [{ path: '', message: 'Multi-file upload must include featuremap.config.json' }],
    }
  }

  const configJson = parseJsonText(configFile)
  if (!configJson.ok) return { ok: false, issues: [configJson.issue] }
  const configParsed = parseWith(FeatureMapConfigSchema, configJson.value, configFile.name)
  if (!configParsed.ok) return { ok: false, issues: configParsed.issues }

  const issues: ValidationIssue[] = []
  const flows: Flow[] = []
  const replays: Replay[] = []
  const stories: Story[] = []
  const translations: TranslatedFile[] = []
  const snapshots = new Map<string, Flow[]>()

  const otherFiles = [...files]
    .filter((file) => file !== configFile)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))

  for (const file of otherFiles) {
    const json = parseJsonText(file)
    if (!json.ok) {
      issues.push(json.issue)
      continue
    }

    const translation = parseTranslationFile(file, json.value)
    if (translation) {
      if (translation.ok) translations.push(translation.value)
      else issues.push(...translation.issues)
      continue
    }

    const maybeSnapshot =
      typeof json.value === 'object' && json.value !== null && 'version' in json.value && 'flows' in json.value
    if (maybeSnapshot) {
      const parsed = parseWith(SnapshotFileSchema, json.value, file.name)
      if (!parsed.ok) {
        issues.push(...parsed.issues)
        continue
      }
      snapshots.set(parsed.value.version, parsed.value.flows)
      continue
    }

    const maybeReplay =
      typeof json.value === 'object' && json.value !== null && 'video' in json.value && 'steps' in json.value
    if (maybeReplay) {
      const parsed = parseWith(ReplayFileSchema, json.value, file.name)
      if (!parsed.ok) {
        issues.push(...parsed.issues)
        continue
      }
      const { $schema: _ignoredSchema, ...replay } = parsed.value
      replays.push(replay)
      continue
    }

    const maybeStory = typeof json.value === 'object' && json.value !== null && 'steps' in json.value
    if (maybeStory) {
      const parsed = parseWith(StoryFileSchema, json.value, file.name)
      if (!parsed.ok) {
        issues.push(...parsed.issues)
        continue
      }
      const { $schema: _ignoredSchema, ...story } = parsed.value
      stories.push(story)
      continue
    }

    const parsedFlow = parseWith(FlowFileSchema, json.value, file.name)
    if (!parsedFlow.ok) {
      issues.push(...parsedFlow.issues)
      continue
    }
    const { $schema: _ignored, ...flow } = parsedFlow.value
    flows.push(flow)
  }

  const { locales, issues: duplicates } = mergeLocaleFiles(translations)
  issues.push(...duplicates)
  if (issues.length > 0) return { ok: false, issues }

  const versions: VersionEntry[] = configParsed.value.versions.map((entry) => {
    const snapshotFlows = matchSnapshotReference(entry, snapshots)
    return snapshotFlows ? { ...entry, snapshot: { flows: snapshotFlows } } : entry
  })

  const { versions: _rawVersions, ...rest } = configParsed.value
  const assembled = safeParseFeatureMap({
    ...rest,
    versions,
    flows,
    ...(replays.length > 0 ? { replays } : {}),
    ...(stories.length > 0 ? { stories } : {}),
    ...(translations.length > 0 ? { locales } : {}),
  })
  if (!assembled.ok) return { ok: false, issues: assembled.issues }

  return {
    ok: true,
    document: assembled.value,
    sourceLabel: `${configParsed.value.meta.name} (${files.length})`,
  }
}

export function parseUploadedDataset(files: UploadedJsonFile[]): DatasetParseResult {
  if (files.length === 0) {
    return {
      ok: false,
      issues: [{ path: '', message: 'Select at least one JSON file to load.' }],
    }
  }
  const single = files[0]
  if (files.length === 1 && single) {
    return parseSingleFile(single)
  }
  return parseMultiFiles(files)
}
