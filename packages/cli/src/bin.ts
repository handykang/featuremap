#!/usr/bin/env node
import { run } from './cli.js'

const exitCode = await run(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  now: () => new Date(),
  cwd: process.cwd(),
})
process.exitCode = exitCode
