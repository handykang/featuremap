import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  CURRENT_VERSION_KEYWORD,
  SCHEMA_VERSION,
  VERSIONS_DIR_NAME,
  VersionLabelSchema,
  loadFeatureMap,
  resolveTarget,
  type VersionEntry,
} from '@featuremap/schema'
import { formatDate, requirePath, UsageError, type CliIo } from '../io.js'

interface RawDocument {
  meta: { currentVersion: string } & Record<string, unknown>
  versions?: VersionEntry[]
}

async function exists(file: string): Promise<boolean> {
  try {
    await stat(file)
    return true
  } catch {
    return false
  }
}

export async function snapshotCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      version: { type: 'string' },
      title: { type: 'string' },
      summary: { type: 'string' },
      'released-at': { type: 'string' },
      force: { type: 'boolean', default: false },
    },
  })
  const target = requirePath(positionals, 'snapshot')
  const version = values.version
  if (!version) throw new UsageError('featuremap snapshot: --version <v> is required')
  if (version === CURRENT_VERSION_KEYWORD) throw new UsageError('featuremap snapshot: "current" is reserved and cannot be a version')
  const parsedVersion = VersionLabelSchema.safeParse(version)
  if (!parsedVersion.success) throw new UsageError(`featuremap snapshot: invalid --version "${version}"`)

  const doc = await loadFeatureMap(target)
  const resolved = await resolveTarget(target)
  const snapshotRelative = `${VERSIONS_DIR_NAME}/${version}.json`
  const snapshotFile = path.join(resolved.root, snapshotRelative)

  const listed = doc.versions.find((entry) => entry.version === version)
  if ((listed?.snapshot !== undefined || (await exists(snapshotFile))) && !values.force) {
    throw new UsageError(`featuremap snapshot: version "${version}" already exists (use --force to overwrite)`)
  }

  const releasedAt = values['released-at'] ?? formatDate(io.now())
  const snapshot = { schemaVersion: SCHEMA_VERSION, version, flows: doc.flows }
  await mkdir(path.dirname(snapshotFile), { recursive: true })
  await writeFile(snapshotFile, `${JSON.stringify(snapshot, null, 2)}\n`)

  const raw = JSON.parse(await readFile(resolved.entry, 'utf8')) as RawDocument
  const rawVersions = raw.versions ?? []
  const existing = rawVersions.find((candidate) => candidate.version === version)
  const title = values.title ?? existing?.title
  const summary = values.summary ?? existing?.summary
  const entry: VersionEntry = {
    version,
    releasedAt: values['released-at'] ?? existing?.releasedAt ?? releasedAt,
    ...(title !== undefined ? { title } : {}),
    ...(summary !== undefined ? { summary } : {}),
    snapshot: snapshotRelative,
  }
  raw.meta.currentVersion = version
  raw.versions = existing
    ? rawVersions.map((candidate) => (candidate.version === version ? entry : candidate))
    : [...rawVersions, entry]
  await writeFile(resolved.entry, `${JSON.stringify(raw, null, 2)}\n`)

  await loadFeatureMap(target)
  io.stdout(`✓ snapshot ${version} saved to ${snapshotRelative}; meta.currentVersion is now ${version}\n`)
  return 0
}
