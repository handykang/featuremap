import { execFile } from 'node:child_process'
import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { UsageError } from '../io.js'

const MAX_OUTPUT_BYTES = 256 * 1024 * 1024
const USUAL_BASES = ['origin/HEAD', 'origin/main', 'origin/master', 'main', 'master']

const VARIABLES_THAT_NAME_A_REPOSITORY = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX', 'GIT_OBJECT_DIRECTORY']

export class NoRepositoryError extends UsageError {}

export interface Repository {
  top: string
  folder: string
  git: (...args: string[]) => Promise<Buffer>
}

export interface BranchPoint {
  name: string
  sha: string
}

class GitError extends Error {
  constructor(
    message: string,
    readonly exitCode: unknown,
  ) {
    super(message)
  }
}

function runGit(cwd: string, args: readonly string[], env = process.env): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, env, encoding: 'buffer', maxBuffer: MAX_OUTPUT_BYTES }, (error, stdout, stderr) => {
      if (error) reject(new GitError(stderr.toString().trim() || error.message, error.code))
      else resolve(stdout)
    })
  })
}

const namesIn = (output: Buffer) => output.toString().split('\0').filter(Boolean)
const lineIn = (output: Buffer) => output.toString().replace(/\n$/, '')

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

async function openAt(start: string, env?: NodeJS.ProcessEnv): Promise<Repository> {
  const top = lineIn(await runGit(start, ['rev-parse', '--show-toplevel'], env))
  const folder = lineIn(await runGit(start, ['rev-parse', '--show-prefix'], env)).replace(/\/$/, '')
  return { top, folder, git: (...args) => runGit(top, args, env) }
}

export async function openRepository(root: string, command: string, hint = ''): Promise<Repository> {
  return openAt(root).catch((error: unknown) => {
    throw new NoRepositoryError(`featuremap ${command} needs a Git repository: ${reasonOf(error)}${hint}`)
  })
}

export async function openOtherRepository(start: string, command: string): Promise<Repository> {
  const isFolder = await stat(start).then((info) => info.isDirectory(), () => false)
  if (!isFolder) throw new UsageError(`featuremap ${command}: --repo is not a folder: ${start}`)
  const env = { ...process.env }
  for (const name of VARIABLES_THAT_NAME_A_REPOSITORY) delete env[name]
  return openAt(start, env).catch((error: unknown) => {
    throw new UsageError(`featuremap ${command}: --repo is not in a Git repository: ${start}\n${reasonOf(error)}`)
  })
}

export async function locateInRepository({ top }: Repository, folder: string): Promise<string | null> {
  const relative = path.relative(await realpath(top), await realpath(folder))
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return null
  return relative.split(path.sep).join('/')
}

export function findSha({ git }: Repository, name: string): Promise<string | null> {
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
      ? `featuremap ${command}: no main branch found in ${repository.top}, so pass --since <branch or SHA>`
      : `featuremap ${command}: unknown branch or SHA "${since}" in ${repository.top}`,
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

export async function listPresentFiles({ git }: Repository): Promise<string[]> {
  const [present, deleted] = await Promise.all([
    git('ls-files', '--cached', '--others', '--exclude-standard', '-z'),
    git('ls-files', '--deleted', '-z'),
  ])
  const gone = new Set(namesIn(deleted))
  return namesIn(present).filter((file) => !gone.has(file))
}

const NOTHING_FOUND = 1

export interface Mention {
  file: string
  word: string
}

export async function findMentions({ git }: Repository, words: readonly string[]): Promise<Mention[]> {
  if (words.length === 0) return []
  const patterns = words.flatMap((word) => ['-e', word])
  const found = await git('grep', '--untracked', '--full-name', '--null', '--no-color', '--no-line-number', '--no-column', '--no-heading', '--no-break', '-I', '-i', '-o', '-F', ...patterns).catch((error: unknown) => {
    if (error instanceof GitError && error.exitCode === NOTHING_FOUND) return Buffer.alloc(0)
    throw error
  })
  return found
    .toString()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [file = '', word = ''] = line.split('\0')
      return { file, word }
    })
}

export async function listLinks({ git, top }: Repository): Promise<string[]> {
  return namesIn(await git('ls-files', '--stage', '-z'))
    .filter((entry) => entry.startsWith('120000 '))
    .map((entry) => path.join(top, entry.slice(entry.indexOf('\t') + 1)))
}

export async function listFilesAt({ git }: Repository, sha: string): Promise<string[]> {
  return namesIn(await git('ls-tree', '-r', '--name-only', '--full-tree', '-z', sha))
}

export function readFileAt({ git }: Repository, sha: string, file: string): Promise<Buffer> {
  return git('cat-file', '--filters', `${sha}:${file}`)
}
