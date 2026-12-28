import { parseArgs } from 'node:util'
import { loadFeatureMap, queryFeatureMap } from '@featuremap/schema'
import { addChecks, loadChecksOption } from '../checks.js'
import { formatQueryMarkdown } from '../format.js'
import { parseFormat, requirePath, type CliIo } from '../io.js'

export async function queryCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      who: { type: 'string' },
      route: { type: 'string' },
      flow: { type: 'string' },
      card: { type: 'string' },
      story: { type: 'string' },
      keyword: { type: 'string' },
      checks: { type: 'string', multiple: true },
      format: { type: 'string' },
    },
  })
  const target = requirePath(positionals, 'query')
  const format = parseFormat(values.format, 'json')

  const doc = await loadFeatureMap(target)
  const checks = await loadChecksOption(values.checks, doc, io)
  const found = queryFeatureMap(doc, {
    ...(values.who !== undefined ? { who: values.who } : {}),
    ...(values.route !== undefined ? { route: values.route } : {}),
    ...(values.flow !== undefined ? { flow: values.flow } : {}),
    ...(values.card !== undefined ? { card: values.card } : {}),
    ...(values.story !== undefined ? { story: values.story } : {}),
    ...(values.keyword !== undefined ? { keyword: values.keyword } : {}),
  })
  const result = checks ? addChecks(found, checks, doc) : found
  io.stdout(format === 'json' ? `${JSON.stringify(result, null, 2)}\n` : formatQueryMarkdown(result))
  return 0
}
