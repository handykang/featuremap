import path from 'node:path'
import { parseArgs } from 'node:util'
import { loadFeatureMap, resolveTarget } from '@featuremap/schema'
import { loadCaptureConfig } from '../capture/config.js'
import { AFFECTED_OPTIONS, describeBlindSpots, reportAffectedCards } from '../git/affected.js'
import { requirePath, type CliIo } from '../io.js'

export async function affectedCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { ...AFFECTED_OPTIONS, config: { type: 'string' }, json: { type: 'boolean', default: false } },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'affected'))
  const document = await loadFeatureMap(target)
  const resolved = await resolveTarget(target)
  const config = await loadCaptureConfig(resolved.root, values.config && path.resolve(io.cwd, values.config), 'affected')
  const report = await reportAffectedCards(document, resolved, values, { command: 'affected', cwd: io.cwd, settings: config.affected })
  if (values.json) {
    io.stdout(`${JSON.stringify(report, null, 2)}\n`)
    return 0
  }
  for (const { id, title, files } of report.cards) io.stdout(`${id} · ${title}\n${files.map((file) => `    ${file}\n`).join('')}`)
  io.stdout(`${report.cards.length} affected since ${report.since} (${report.sha.slice(0, 7)})\n`)
  io.stderr(describeBlindSpots(report))
  return 0
}
