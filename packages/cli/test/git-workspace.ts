import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Card } from '@featuremap/schema'

const IDENTITY = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.hooksPath=/dev/null']

export interface GitWorkspace {
  root: string
  write: (file: string, content: string | Uint8Array) => Promise<void>
  save: () => void
  git: (...args: string[]) => string
}

export async function makeGitWorkspace(files: Record<string, string | Uint8Array>): Promise<GitWorkspace> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'featuremap-git-'))
  const git = (...args: string[]) => execFileSync('git', [...IDENTITY, ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' })
  const write = async (file: string, content: string | Uint8Array) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), content)
  }
  const save = () => {
    git('add', '--all')
    git('commit', '--quiet', '--message', 'save')
  }
  git('init', '--quiet', '--initial-branch', 'main')
  for (const [file, content] of Object.entries(files)) await write(file, content)
  save()
  git('switch', '--quiet', '--create', 'feature')
  return { root, write, save, git }
}

export function singleFileMap(cards: Card[], meta: object = {}): string {
  const columns = [{ key: 'web', label: 'Web', kind: 'web' }]
  return JSON.stringify({
    schemaVersion: '1.0',
    meta: { name: 'Shop', frame: 'desktop', currentVersion: '1.0.0', columns, ...meta },
    flows: [{ id: 'main', title: 'Main', cards }],
  })
}

export function makeIo(cwd: string) {
  const output = { stdout: '', stderr: '' }
  const io = {
    stdout: (text: string) => (output.stdout += text),
    stderr: (text: string) => (output.stderr += text),
    now: () => new Date('2026-12-26T00:00:00Z'),
    cwd,
  }
  return { output, io }
}
