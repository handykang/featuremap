import { spawn } from 'node:child_process'
import { mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const bin = fileURLToPath(new URL('../dist/bin.js', import.meta.url))

async function queryLargeMap() {
  const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'featuremap-bin-')), 'featuremap.json')
  const cards = Array.from({ length: 5_000 }, (_, index) => ({ id: `card${index}`, title: 'Card '.repeat(20) }))
  const meta = { name: 'Large', frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] }
  await writeFile(file, JSON.stringify({ schemaVersion: '1.0', meta, flows: [{ id: 'main', title: 'Main', cards }] }))
  const child = spawn(process.execPath, [bin, 'query', file])
  let stderr = ''
  child.stderr.on('data', (chunk) => (stderr += chunk))
  const closed = new Promise<{ code: number | null; stderr: string }>((resolve) => child.on('close', (code) => resolve({ code, stderr })))
  return { child, closed }
}

it('keeps all output for a reader that pauses longer than the grace time', async () => {
  const { child, closed } = await queryLargeMap()
  await new Promise((resolve) => setTimeout(resolve, 6_500))
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))

  expect((await closed).code).toBe(0)
  expect(() => JSON.parse(output)).not.toThrow()
})
