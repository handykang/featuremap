import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadFeatureMap, resolveTarget } from '@featuremap/schema'
import { loadCaptureConfig } from '../capture/config.js'
import { assertHttpUrl, formatDate, requirePath, type CliIo } from '../io.js'
import { findMissingConnections, planRecordings } from '../replay/plan.js'
import { recordReplay, type RecordReplay } from '../replay/recorder.js'
import { saveRecording } from '../replay/store.js'

const here = path.dirname(fileURLToPath(import.meta.url))

export async function recordCommand(
  args: string[],
  io: CliIo,
  record: RecordReplay = recordReplay,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      replay: { type: 'string', multiple: true, default: [] },
      'base-url': { type: 'string' },
      config: { type: 'string' },
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'record'))
  assertHttpUrl(values['base-url'], 'record')

  const document = await loadFeatureMap(target)
  const resolved = await resolveTarget(target)
  const config = await loadCaptureConfig(resolved.root, values.config && path.resolve(io.cwd, values.config), 'record')
  const plans = planRecordings(document, config, values.replay, values['base-url'])

  const source = { searchFrom: [resolved.root, io.cwd, here], launchOptions: config.launchOptions }
  for (const plan of plans) {
    for (const { from, to } of findMissingConnections(document, plan)) {
      io.stderr(`! ${plan.id}: no connection between "${from}" and "${to}" on the map\n`)
    }
    const replay = await saveRecording(resolved, plan, await record(source, plan), formatDate(io.now()))
    const seconds = replay.steps.at(-1)!.endsAt.toFixed(1)
    io.stdout(`✓ ${replay.id}: ${replay.steps.length} steps, ${seconds}s, saved ${replay.video}\n`)
  }
  return 0
}
