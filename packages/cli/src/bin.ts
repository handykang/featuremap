#!/usr/bin/env node
import { run } from './cli.js'

const LEFTOVER_CHILD_GRACE_MS = 5_000

const exitCode = await run(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  now: () => new Date(),
  cwd: process.cwd(),
})
process.exitCode = exitCode
setInterval(() => {
  if (process.stdout.writableLength + process.stderr.writableLength === 0) process.exit()
}, LEFTOVER_CHILD_GRACE_MS).unref()
