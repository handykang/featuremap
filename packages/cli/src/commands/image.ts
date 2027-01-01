import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadBundle } from '../bundle.js'
import { loadCaptureConfig } from '../capture/config.js'
import { assertKnown } from '../capture/plan.js'
import { startDevServer } from '../dev-server.js'
import { saveFlowImage } from '../flow-image.js'
import { parseTheme, requirePath, UsageError, type CliIo } from '../io.js'
import { chooseMapLanguage } from '../translations.js'

const here = path.dirname(fileURLToPath(import.meta.url))

function chooseFlow(requested: readonly string[], known: readonly string[]): string {
  const [flowId, ...others] = requested
  if (flowId === undefined || others.length > 0) throw new UsageError(`featuremap image: choose one flow with --flow (known: ${known.join(', ')})`)
  assertKnown('flow', [flowId], known, 'image')
  return flowId
}

export async function imageCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      flow: { type: 'string', multiple: true, default: [] },
      out: { type: 'string', short: 'o' },
      theme: { type: 'string', default: 'light' },
      lang: { type: 'string' },
      column: { type: 'string' },
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'image'))
  const theme = parseTheme(values.theme)
  const { wholeDocument: document, root } = await loadBundle(target)
  const flowId = chooseFlow(values.flow, document.flows.map(({ id }) => id))
  const language = chooseMapLanguage(values.lang, document, 'image')
  if (values.column !== undefined) assertKnown('column', [values.column], document.meta.columns.map(({ key }) => key), 'image')
  const out = path.resolve(io.cwd, values.out ?? `${flowId}.png`)
  if (path.extname(out).toLowerCase() !== '.png') throw new UsageError(`featuremap image: --out must end in .png (got "${values.out}")`)

  const { missingAssets } = await loadBundle(target, { flows: [flowId] })
  for (const missing of missingAssets) io.stderr(`! missing file: ${missing}\n`)
  const { launchOptions } = await loadCaptureConfig(root, undefined, 'image')
  await mkdir(path.dirname(out), { recursive: true })
  const server = await startDevServer({ target, port: 0, portExplicit: true, host: '127.0.0.1' })
  try {
    const address = new URLSearchParams({ flow: flowId, lang: language, ...(values.column ? { column: values.column } : {}) })
    const { leftOut } = await saveFlowImage({ searchFrom: [root, io.cwd, here], launchOptions }, { url: `${server.url}/?${address}`, flowId, theme, out })
    if (leftOut > 0) io.stderr(`! ${leftOut} image${leftOut === 1 ? '' : 's'} left out: the site blocks copying\n`)
    io.stdout(`✓ ${flowId}: saved ${out}\n`)
  } finally {
    await server.close()
  }
  return 0
}
