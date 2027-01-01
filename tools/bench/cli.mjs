import { spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { printComparison, summarize } from './stats.mjs'

const { values } = parseArgs({
  options: {
    repo: { type: 'string', multiple: true, default: [] },
    work: { type: 'string', default: '/tmp/featuremap-bench' },
    cards: { type: 'string', default: '300' },
    runs: { type: 'string', default: '7' },
  },
})
const repos = values.repo.map((entry) => entry.split('=')).map(([label, folder]) => ({ label, bin: path.resolve(folder, 'packages/cli/dist/bin.js') }))
const map = path.join(values.work, `map-${values.cards}`, 'featuremap.json')
if (!existsSync(map)) throw new Error(`Run viewer.mjs --prepare first: ${map} is missing`)
const out = path.join(values.work, 'cli-out')
const small = path.resolve(import.meta.dirname, '../../examples/multi-file')
const COMMANDS = {
  '--version': ['--version'],
  'validate, example': ['validate', small],
  'build, example': ['build', small, '-o', out],
  [`validate, ${values.cards} cards`]: ['validate', map],
  [`query, ${values.cards} cards`]: ['query', map, '--keyword', 'flow-3'],
  [`build, ${values.cards} cards`]: ['build', map, '-o', out],
  [`build --reader, ${values.cards} cards`]: ['build', map, '--reader', '-o', out],
  [`build --single-file, ${values.cards} cards`]: ['build', map, '--single-file', '-o', `${out}.html`],
}

function measure(bin, args) {
  rmSync(out, { recursive: true, force: true })
  rmSync(`${out}.html`, { force: true })
  const started = process.hrtime.bigint()
  const { status, stderr } = spawnSync('/usr/bin/time', ['-l', process.execPath, bin, ...args], { encoding: 'utf8' })
  const taken = Number(process.hrtime.bigint() - started) / 1e6
  if (status !== 0) throw new Error(stderr)
  return { 'time (ms)': taken, 'peak memory (MB)': Number(/(\d+)\s+maximum resident set size/.exec(stderr)?.[1]) / 1024 / 1024 }
}

for (const [name, args] of Object.entries(COMMANDS)) {
  const found = Object.fromEntries(repos.map(({ label }) => [label, []]))
  for (let run = 0; run < Number(values.runs); run += 1) {
    for (const { label, bin } of run % 2 ? [...repos].reverse() : repos) found[label].push(measure(bin, args))
  }
  printComparison(name, Object.fromEntries(Object.entries(found).map(([label, list]) => [label, summarize(list)])))
}
rmSync(out, { recursive: true, force: true })
rmSync(`${out}.html`, { force: true })
