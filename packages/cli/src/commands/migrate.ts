import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  DEFAULT_MIGRATED_VERSION,
  FLOWS_DIR_NAME,
  SCHEMA_VERSION,
  VERSIONS_DIR_NAME,
  CONFIG_FILE_NAME,
  FeatureMapValidationError,
  loadFeatureMap,
  migrateFlowDocs,
  type FeatureMapDocument,
  type MigrationReport,
} from '@featuremap/schema'
import { formatDate, requirePath, UsageError, type CliIo } from '../io.js'

async function exists(file: string): Promise<boolean> {
  try {
    await stat(file)
    return true
  } catch {
    return false
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`)
}

async function writeSingle(document: FeatureMapDocument, out: string): Promise<void> {
  await writeJson(out, document)
}

async function writeSplit(document: FeatureMapDocument, outDir: string, releasedAt: string): Promise<void> {
  const version = document.meta.currentVersion
  const snapshotRelative = `${VERSIONS_DIR_NAME}/${version}.json`
  const config = {
    schemaVersion: SCHEMA_VERSION,
    meta: document.meta,
    versions: [{ version, releasedAt, snapshot: snapshotRelative }],
  }
  await writeJson(path.join(outDir, CONFIG_FILE_NAME), config)
  for (const [index, flow] of document.flows.entries()) {
    const prefix = String(index + 1).padStart(2, '0')
    await writeJson(path.join(outDir, FLOWS_DIR_NAME, `${prefix}-${flow.id}.json`), flow)
  }
  await writeJson(path.join(outDir, snapshotRelative), { schemaVersion: SCHEMA_VERSION, version, flows: document.flows })
}

function formatReport(report: MigrationReport, out: string, isSplit: boolean): string {
  const lines = [
    `✓ migrated ${report.flows} flows, ${report.cards} cards, ${report.edges} edges → ${out}${isSplit ? ' (split)' : ''}`,
  ]
  if (report.reviewNotes.length > 0) {
    lines.push(`  review recommended (${report.reviewNotes.length}):`)
    for (const note of report.reviewNotes) lines.push(`    - ${note}`)
  }
  return `${lines.join('\n')}\n`
}

export async function migrateCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      split: { type: 'boolean', default: false },
      version: { type: 'string' },
      force: { type: 'boolean', default: false },
    },
  })
  const source = requirePath(positionals, 'migrate')
  if (!values.out) throw new UsageError('featuremap migrate: --out <path> is required')

  const out = path.resolve(io.cwd, values.out)
  const entry = values.split ? path.join(out, CONFIG_FILE_NAME) : out
  if ((await exists(entry)) && !values.force) {
    throw new UsageError(`featuremap migrate: ${values.out} already has output (use --force to overwrite)`)
  }

  let raw: unknown
  try {
    raw = JSON.parse(await readFile(path.resolve(io.cwd, source), 'utf8'))
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unreadable'
    throw new FeatureMapValidationError([{ path: '', message: `cannot read flow-docs file: ${reason}`, file: source }])
  }

  const { document, report } = migrateFlowDocs(raw, { version: values.version ?? DEFAULT_MIGRATED_VERSION })
  if (values.split) await writeSplit(document, out, formatDate(io.now()))
  else await writeSingle(document, out)

  await loadFeatureMap(values.split ? out : entry)
  io.stdout(formatReport(report, values.out, values.split))
  return 0
}
