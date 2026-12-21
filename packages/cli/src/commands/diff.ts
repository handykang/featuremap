import { parseArgs } from 'node:util'
import { diffFeatureMaps, loadFeatureMap, resolveVersionFlows } from '@featuremap/schema'
import { formatDiffMarkdown } from '../format.js'
import { parseFormat, requirePath, UsageError, type CliIo } from '../io.js'

export async function diffCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      from: { type: 'string' },
      to: { type: 'string' },
      format: { type: 'string' },
    },
  })
  const target = requirePath(positionals, 'diff')
  if (!values.from) throw new UsageError('featuremap diff: --from <version> is required')
  if (!values.to) throw new UsageError('featuremap diff: --to <version|current> is required')
  const format = parseFormat(values.format, 'md')

  const doc = await loadFeatureMap(target)
  const from = resolveVersionFlows(doc, values.from)
  const to = resolveVersionFlows(doc, values.to)
  const diff = diffFeatureMaps({ flows: from.flows }, { flows: to.flows })

  if (format === 'json') {
    io.stdout(`${JSON.stringify({ from: from.label, to: to.label, ...diff }, null, 2)}\n`)
  } else {
    io.stdout(formatDiffMarkdown(from.label, to.label, diff))
  }
  return 0
}
