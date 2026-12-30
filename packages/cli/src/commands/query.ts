import { parseArgs } from 'node:util'
import { loadFeatureMap, localizeMap, queryFeatureMap } from '@featuremap/schema'
import { addChecks, CHECKS_OPTIONS, describeCodeSettingWarnings, judgeChecks, parseChecksOptions } from '../checks.js'
import { formatQueryMarkdown } from '../format.js'
import { parseFormat, requirePath, type CliIo } from '../io.js'
import { chooseMapLanguage } from '../translations.js'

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
      lang: { type: 'string' },
      ...CHECKS_OPTIONS,
      format: { type: 'string' },
    },
  })
  const target = requirePath(positionals, 'query')
  const format = parseFormat(values.format, 'json')

  const request = await parseChecksOptions(values, target, { command: 'query', cwd: io.cwd })
  const map = await loadFeatureMap(target)
  const { document: doc } = localizeMap(map, chooseMapLanguage(values.lang, map, 'query'))
  const checks = request && (await judgeChecks(request, doc))
  const found = queryFeatureMap(doc, {
    ...(values.who !== undefined ? { who: values.who } : {}),
    ...(values.route !== undefined ? { route: values.route } : {}),
    ...(values.flow !== undefined ? { flow: values.flow } : {}),
    ...(values.card !== undefined ? { card: values.card } : {}),
    ...(values.story !== undefined ? { story: values.story } : {}),
    ...(values.keyword !== undefined ? { keyword: values.keyword } : {}),
  })
  const result = checks ? addChecks(found, checks) : found
  io.stdout(format === 'json' ? `${JSON.stringify(result, null, 2)}\n` : formatQueryMarkdown(result))
  if (checks) io.stderr(describeCodeSettingWarnings(checks))
  return 0
}
