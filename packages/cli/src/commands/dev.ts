import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { CHECKS_OPTIONS, parseViewerChecksOptions } from '../checks.js'
import { describePayload, PortInUseError, startDevServer } from '../dev-server.js'
import { requirePath, UsageError, type CliIo } from '../io.js'
import { parseReaderOptions, READER_FLAGS } from '../reader-options.js'

const DEFAULT_PORT = 4173
const DEFAULT_HOST = '127.0.0.1'

function openBrowser(url: string): void {
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  const child = spawn(command, args, { stdio: 'ignore', detached: true })
  child.on('error', () => undefined)
  child.unref()
}

export async function devCommand(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      port: { type: 'string', short: 'p' },
      host: { type: 'string', default: DEFAULT_HOST },
      open: { type: 'boolean', default: false },
      ...CHECKS_OPTIONS,
      ...READER_FLAGS,
    },
  })
  const target = path.resolve(io.cwd, requirePath(positionals, 'dev'))
  const port = values.port === undefined ? DEFAULT_PORT : Number(values.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new UsageError(`--port must be an integer between 0 and 65535 (got "${values.port}")`)
  }
  const reader = await parseReaderOptions(values, io)
  await stat(target).catch(() => {
    throw new UsageError(`featuremap dev: path does not exist: ${target}`)
  })

  const checks = await parseViewerChecksOptions(values, target, { command: 'dev', cwd: io.cwd })

  let server
  try {
    server = await startDevServer({
      target,
      port,
      portExplicit: values.port !== undefined,
      host: values.host,
      ...(reader ? { reader } : { checks }),
      onChecksWarning: io.stderr,
      onReload: (payload) => io.stderr(`${describePayload(payload)}\n`),
    })
  } catch (error) {
    if (error instanceof PortInUseError) throw new UsageError(`featuremap dev: ${error.message}`)
    throw error
  }

  io.stdout(`featuremap dev → ${server.url}\n  watching ${target}\n  press Ctrl+C to stop\n`)
  if (values.open) openBrowser(server.url)

  await new Promise<void>((resolve) => {
    const stop = () => resolve()
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  })
  await server.close()
  io.stdout('featuremap dev stopped\n')
  return 0
}
