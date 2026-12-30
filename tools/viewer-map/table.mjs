import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { leaveOutNewScreens, readEarlierMap } from './earlier-screens.mjs'
import { writeReusedMap } from './sample/reused-map.mjs'
import { makeSampleShop } from './sample/shop.mjs'
import { writeSizedMap } from './sample/sized-map.mjs'
import { writeTranslatedMap } from './sample/translated-map.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const currentSource = path.resolve(here, '../..')
const captureConfig = path.join(here, 'featuremap.capture.mjs')
const SAMPLE_FILE = 'tools/viewer-map/sample/featuremap.json'
const MAP_FILE = 'tools/viewer-map/featuremap.json'
const VIEWER_ONLY = ['--filter', '@featuremap/cli...', 'run', 'build']

const cliOf = (source) => path.join(source, 'packages/cli/dist/bin.js')
const say = (text) => process.stderr.write(`viewer:table: ${text}\n`)
const interruption = new AbortController()

function run(command, args, { cwd = currentSource, env = {}, keepOutput = false, isStoppable = true } = {}) {
  const signal = isStoppable ? interruption.signal : undefined
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, signal, stdio: ['ignore', keepOutput ? 'pipe' : process.stderr, 'inherit'] })
    let output = ''
    child.stdout?.on('data', (chunk) => (output += chunk))
    child.once('error', (error) => {
      const hasStarted = child.pid !== undefined
      if (!hasStarted) reject(error)
    })
    child.once('close', (code) => resolve({ code, output }))
  })
}

async function mustRun(command, args, options) {
  const { code, output } = await run(command, args, options)
  if (code !== 0) throw new Error(`${path.basename(command)} ${args.join(' ')} exited with ${code}`)
  return output.trim()
}

async function removeWorktree(folder) {
  await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  await run('git', ['worktree', 'remove', '--force', folder], { isStoppable: false })
}

async function finishAll(tasks) {
  const failure = (await Promise.allSettled(tasks)).find(({ status }) => status === 'rejected')
  if (failure) throw failure.reason
}

async function buildEarlierViewer(folder, sha) {
  await mustRun('git', ['worktree', 'add', '--detach', '--quiet', folder, sha])
  await mustRun('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: folder })
  await mustRun('pnpm', VIEWER_ONLY, { cwd: folder })
}

async function serve(source, sample, options = []) {
  const child = spawn(process.execPath, [cliOf(source), 'dev', sample, '--port', '0', ...options], {
    signal: interruption.signal,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const closed = new Promise((resolve) => child.once('close', resolve))
  const url = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', () => reject(new Error(`featuremap dev stopped before it showed ${sample}`)))
    child.stdout.on('data', (chunk) => {
      const address = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk))
      if (address) resolve(address[0])
    })
  })
  const stop = async () => {
    child.kill()
    await closed
  }
  return { url, stop }
}

async function listScreensToShoot(source, isEarlier) {
  const current = JSON.parse(await readFile(path.join(currentSource, MAP_FILE), 'utf8'))
  if (!isEarlier) return current
  const { map, newScreens } = leaveOutNewScreens(current, await readEarlierMap(path.join(source, MAP_FILE)))
  if (newScreens.length > 0) say(`these are not in the earlier list of screens, so they have no before image\n${newScreens.map((name) => `  - ${name}`).join('\n')}`)
  return map
}

async function shootViewer({ source, sample, translated, reused, manyCards, folder, checksOptions, isEarlier = false }) {
  await mkdir(folder)
  const map = path.join(folder, 'featuremap.json')
  await writeFile(map, JSON.stringify(await listScreensToShoot(source, isEarlier), null, 2))
  const servers = []
  try {
    servers.push(await serve(source, sample))
    servers.push(await serve(source, sample, ['--reader', '--theme', 'light']))
    servers.push(await serve(source, manyCards))
    const [viewer, reader, many] = servers
    const withChecks = await serve(source, sample, checksOptions).catch((error) => {
      if (!isEarlier) throw error
      say('the earlier viewer has no --checks, so it shows the same map without them')
      return null
    })
    if (withChecks) servers.push(withChecks)
    const translatedServers = await Promise.all([serve(source, translated), serve(source, translated, ['--reader', '--theme', 'light'])]).catch((error) => {
      if (!isEarlier) throw error
      say('the earlier viewer has no translations, so the language screens have no before image')
      return []
    })
    servers.push(...translatedServers)
    const [languages, readerLanguages] = translatedServers
    const reusedServer = await serve(source, reused).catch((error) => {
      if (!isEarlier) throw error
      say('the earlier viewer has no reused flows, so those screens have no before image')
      return null
    })
    if (reusedServer) servers.push(reusedServer)
    const { output } = await run(
      process.execPath,
      [cliOf(currentSource), 'capture', map, '--config', captureConfig, '--base-url', viewer.url, '--json'],
      { env: { VIEWER_MAP_READER_URL: reader.url, VIEWER_MAP_MANY_URL: many.url, VIEWER_MAP_CHECKS_URL: (withChecks ?? viewer).url, VIEWER_MAP_LANGUAGES_URL: languages?.url ?? '', VIEWER_MAP_READER_LANGUAGES_URL: readerLanguages?.url ?? '', VIEWER_MAP_REUSED_URL: reusedServer?.url ?? '' }, keepOutput: true },
    )
    if (!output) throw new Error('featuremap capture could not start')
    const { results } = JSON.parse(output)
    const failed = results.filter(({ status }) => status === 'failed')
    return { map, failed, hasNoScreen: results.every(({ status }) => status !== 'saved') }
  } finally {
    await Promise.all(servers.map(({ stop }) => stop()))
  }
}

const describeFailures = (failed) => failed.map(({ card, column, reason }) => `  - ${card} · ${column}: ${reason}`).join('\n')

async function chooseBeforeSample(beforeSource) {
  const current = path.join(currentSource, SAMPLE_FILE)
  const { code } = await run(process.execPath, [cliOf(beforeSource), 'validate', current], { keepOutput: true })
  if (code === 0) return current
  say(`the earlier viewer cannot open today's sample map, so it shows its own`)
  return path.join(beforeSource, SAMPLE_FILE)
}

async function makeTable({ since, out, imageUrl, work }) {
  const sha = await mustRun('git', ['merge-base', since, 'HEAD'], { keepOutput: true })
  const beforeSource = path.join(work, 'source')
  try {
    say(`building the viewers of ${since} (${sha.slice(0, 7)}) and of this branch`)
    await finishAll([buildEarlierViewer(beforeSource, sha), mustRun('pnpm', VIEWER_ONLY)])

    say('taking the screenshots')
    const { options: checksOptions } = await makeSampleShop(path.join(work, 'shop'))
    const manyCards = await writeSizedMap(path.join(work, 'many'), 14, 'ko')
    const translated = await writeTranslatedMap(path.join(work, 'translated'))
    const reused = await writeReusedMap(path.join(work, 'reused'))
    const before = await shootViewer({ source: beforeSource, sample: await chooseBeforeSample(beforeSource), translated, reused, manyCards, folder: path.join(work, 'before'), checksOptions, isEarlier: true })
    if (before.hasNoScreen) throw new Error(`no screen of the earlier viewer could be taken\n${describeFailures(before.failed)}`)
    if (before.failed.length > 0) say(`these have no before image and will read as new screens\n${describeFailures(before.failed)}`)
    const after = await shootViewer({ source: currentSource, sample: path.join(currentSource, SAMPLE_FILE), translated, reused, manyCards, folder: path.join(work, 'after'), checksOptions })
    if (after.failed.length > 0) throw new Error(`some screens of this branch could not be taken\n${describeFailures(after.failed)}`)

    const options = [...(out ? ['--out', path.resolve(out)] : []), ...(imageUrl ? ['--image-url', imageUrl] : [])]
    const table = await mustRun(process.execPath, [cliOf(currentSource), 'pr-table', after.map, '--before', before.map, '--config', captureConfig, ...options], {
      keepOutput: true,
    })
    if (table) process.stdout.write(`${table}\n`)
    else say(`the viewer looks the same as at ${since}`)
  } finally {
    await removeWorktree(beforeSource)
  }
}

const { values } = parseArgs({
  options: {
    since: { type: 'string', default: 'origin/main' },
    out: { type: 'string', short: 'o' },
    'image-url': { type: 'string' },
  },
})

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => interruption.abort())
const work = await realpath(await mkdtemp(path.join(os.tmpdir(), 'featuremap-viewer-table-')))
try {
  await makeTable({ since: values.since, out: values.out, imageUrl: values['image-url'], work })
} catch (error) {
  say(interruption.signal.aborted ? 'stopped' : error.message)
  process.exitCode = 1
} finally {
  await rm(work, { recursive: true, force: true })
}
