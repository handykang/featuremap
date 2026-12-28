import { createHash, randomUUID } from 'node:crypto'
import { link, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { UsageError } from '../io.js'

const RETRY_MS = 50
const GIVE_UP_AFTER_MS = 60_000

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code
}

async function claim(file: string): Promise<boolean> {
  const mine = `${file}.${randomUUID()}`
  await writeFile(mine, String(process.pid))
  try {
    await link(mine, file)
    return true
  } catch (error) {
    if (hasCode(error, 'EEXIST')) return false
    throw error
  } finally {
    await rm(mine, { force: true })
  }
}

async function isLeftBehind(file: string): Promise<boolean> {
  const owner = await readFile(file, 'utf8').catch(() => null)
  if (owner === null) return false
  try {
    process.kill(Number(owner), 0)
    return false
  } catch (error) {
    return hasCode(error, 'ESRCH')
  }
}

async function removeLeftBehind(file: string): Promise<void> {
  const cleanup = `${file}.cleanup`
  if (!(await claim(cleanup))) return
  try {
    if (await isLeftBehind(file)) await rm(file, { force: true })
  } finally {
    await rm(cleanup, { force: true })
  }
}

export async function lockFileOf(entry: string): Promise<string> {
  const name = createHash('sha256').update(await realpath(entry)).digest('hex').slice(0, 24)
  return path.join(os.tmpdir(), `featuremap-${name}.lock`)
}

export async function withMapLock<T>(entry: string, work: () => Promise<T>, giveUpAfterMs = GIVE_UP_AFTER_MS): Promise<T> {
  const file = await lockFileOf(entry)
  const giveUpAt = performance.now() + giveUpAfterMs
  while (!(await claim(file))) {
    if (performance.now() > giveUpAt) {
      throw new UsageError(`another featuremap command is still writing this map. If none is running, delete ${file}`)
    }
    if (await isLeftBehind(file)) await removeLeftBehind(file)
    else await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
  }
  try {
    return await work()
  } finally {
    await rm(file, { force: true })
  }
}
