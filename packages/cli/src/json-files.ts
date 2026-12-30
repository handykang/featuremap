import { mkdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

export async function writeAtomically(file: string, content: string | Uint8Array): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.tmp`
  await writeFile(temporary, content)
  await rename(temporary, file)
}

export function stringifyLike(original: string, value: unknown): string {
  const indent = /^[{[]\r?\n([ \t]+)/.exec(original)?.[1] ?? 2
  return `${JSON.stringify(value, null, indent)}${original.endsWith('\n') ? '\n' : ''}`
}
