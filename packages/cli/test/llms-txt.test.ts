import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { USAGE } from '../src/cli.js'

const read = (relative: string) => readFile(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')
const COMMANDS = ['validate', 'snapshot', 'diff', 'query', 'add-run', 'dev', 'build', 'capture', 'image', 'webp', 'affected', 'pr-table', 'record', 'video', 'migrate']

describe('llms.txt', () => {
  it('is identical at the repository root and in the web public directory', async () => {
    expect(await read('../../../llms.txt')).toBe(await read('../../../apps/web/public/llms.txt'))
  })

  it.each(COMMANDS)('documents the %s command that the CLI exposes', async (command) => {
    expect(USAGE).toContain(`  ${command} `)
    expect(await read('../../../llms.txt')).toContain(`- ${command} `)
  })
})
