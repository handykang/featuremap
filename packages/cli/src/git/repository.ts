import { execFile } from 'node:child_process'
import { UsageError } from '../io.js'

const MAX_OUTPUT_BYTES = 256 * 1024 * 1024
const USUAL_BASES = ['origin/HEAD', 'origin/main', 'origin/master', 'main', 'master']

export interface Repository {
  folder: string
  git: (...args: string[]) => Promise<Buffer>
}

export interface BranchPoint {
  name: string
  sha: string
}

function runGit(cwd: string, args: readonly string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, encoding: 'buffer', maxBuffer: MAX_OUTPUT_BYTES }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr.toString().trim() || error.message))
      else resolve(stdout)
    })
  })
}

const namesIn = (output: Buffer) => output.toString().split('\0').filter(Boolean)
const lineIn = (output: Buffer) => output.toString().replace(/\n$/, '')

export async function openRepository(root: string, command: string): Promise<Repository> {
  try {
    const top = lineIn(await runGit(root, ['rev-parse', '--show-toplevel']))
    const folder = lineIn(await runGit(root, ['rev-parse', '--show-prefix'])).replace(/\/$/, '')
    return { folder, git: (...args) => runGit(top, args) }
  } catch (error) {
    throw new UsageError(`featuremap ${command} needs a Git repository: ${error instanceof Error ? error.message : String(error)}`)
  }
}

function findSha({ git }: Repository, name: string): Promise<string | null> {
  return git('rev-parse', '--verify', '--quiet', '--end-of-options', `${name}^{commit}`).then(lineIn, () => null)
}

export async function findBranchPoint(repository: Repository, since: string | undefined, command: string): Promise<BranchPoint> {
  for (const name of since === undefined ? USUAL_BASES : [since]) {
    const base = await findSha(repository, name)
    if (!base) continue
    const sha = await repository.git('merge-base', base, 'HEAD').then(lineIn, () => {
      throw new UsageError(
        `featuremap ${command}: "${name}" and this branch share no history. In a shallow clone, run git fetch --unshallow first`,
      )
    })
    return { name, sha }
  }
  throw new UsageError(
    since === undefined
      ? `featuremap ${command}: no main branch found, so pass --since <branch or SHA>`
      : `featuremap ${command}: unknown branch or SHA "${since}"`,
  )
}

export async function listChangedFiles({ git }: Repository, sha: string): Promise<string[]> {
  const [changed, untracked] = await Promise.all([
    git('diff', '--name-only', '--no-renames', '--no-relative', '--no-ext-diff', '-z', sha, '--'),
    git('ls-files', '--others', '--exclude-standard', '-z'),
  ])
  return [...new Set([...namesIn(changed), ...namesIn(untracked)])].sort()
}

export async function listTrackedFiles({ git }: Repository): Promise<string[]> {
  return namesIn(await git('ls-files', '-z'))
}

export async function listFilesAt({ git }: Repository, sha: string): Promise<string[]> {
  return namesIn(await git('ls-tree', '-r', '--name-only', '--full-tree', '-z', sha))
}

export function readFileAt({ git }: Repository, sha: string, file: string): Promise<Buffer> {
  return git('cat-file', '--filters', `${sha}:${file}`)
}
