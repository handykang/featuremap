#!/usr/bin/env node
import { run } from './cli.js'

const LEFTOVER_CHILD_GRACE_MS = 5_000

function openOutput(stream: NodeJS.WriteStream) {
  let isReaderGone = false
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') throw error
    isReaderGone = true
  })
  return {
    write: (text: string) => {
      if (!isReaderGone) stream.write(text)
    },
    isWritten: () => isReaderGone || stream.writableLength === 0,
  }
}

const stdout = openOutput(process.stdout)
const stderr = openOutput(process.stderr)

const exitCode = await run(process.argv.slice(2), {
  stdout: stdout.write,
  stderr: stderr.write,
  now: () => new Date(),
  cwd: process.cwd(),
})
process.exitCode = exitCode
setInterval(() => {
  if (stdout.isWritten() && stderr.isWritten()) process.exit()
}, LEFTOVER_CHILD_GRACE_MS).unref()
