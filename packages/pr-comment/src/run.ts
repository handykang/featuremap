import { FeatureMapValidationError, formatIssue } from '@featuremap/schema'
import { commentMarker, formatComment } from './comment.js'
import { createGithub, GithubError, type Github } from './github.js'
import { normalizeMapPath, readMapAtCommit, type MapAtCommit } from './map-at-commit.js'
import { findMapChanges } from './screen-changes.js'

export interface PullRequestEvent {
  pull_request?: {
    number: number
    user: { login: string } | null
    head: { sha: string; repo: { full_name: string } | null }
    base: { ref: string; repo: { full_name: string } }
  }
}

export interface RunOptions {
  eventName: string
  event: PullRequestEvent
  mapPath: string
  token: string
  apiUrl: string
  serverUrl: string
  fetch: typeof fetch
}

export type RunResult =
  | { status: 'created' | 'updated' | 'already-up-to-date'; body: string }
  | { status: 'read-only'; body: string }
  | { status: 'nothing-to-say'; reason: string }

const COMMENT_AUTHOR = 'github-actions[bot]'
const READ_ONLY_AUTHOR = 'dependabot[bot]'

export class ActionError extends Error {}

function describeInvalidMap(error: unknown, side: string): string | null {
  if (!(error instanceof FeatureMapValidationError)) return null
  return `the map on the ${side} is not valid: ${error.issues.map(formatIssue).join(' / ')}`
}

async function readBase(github: Github, sha: string, mapPath: string): Promise<{ map: MapAtCommit | null } | { problem: string }> {
  try {
    return { map: await readMapAtCommit(github, sha, mapPath) }
  } catch (error) {
    const problem = describeInvalidMap(error, 'base branch')
    if (problem) return { problem }
    throw error
  }
}

async function readHead(github: Github, sha: string, mapPath: string): Promise<MapAtCommit | null> {
  try {
    return await readMapAtCommit(github, sha, mapPath)
  } catch (error) {
    const problem = describeInvalidMap(error, 'pull request')
    throw problem ? new ActionError(problem) : error
  }
}

async function saveComment(github: Github, pullRequest: number, marker: string, body: string, isWorthStarting: boolean): Promise<RunResult> {
  const previous = (await github.comments(pullRequest)).find(
    (comment) => comment.user?.login === COMMENT_AUTHOR && comment.body?.startsWith(marker),
  )
  if (!previous && !isWorthStarting) return { status: 'nothing-to-say', reason: 'no card changed' }
  if (previous?.body === body) return { status: 'already-up-to-date', body }
  try {
    if (previous) await github.updateComment(previous.id, body)
    else await github.createComment(pullRequest, body)
  } catch (error) {
    if (!(error instanceof GithubError) || error.status !== 403) throw error
    throw new ActionError('the token may not write comments: add "pull-requests: write" to the workflow permissions')
  }
  return { status: previous ? 'updated' : 'created', body }
}

export async function run(options: RunOptions): Promise<RunResult> {
  const pullRequest = options.event.pull_request
  if (options.eventName !== 'pull_request' || !pullRequest) {
    throw new ActionError(`run this action on "pull_request", not on "${options.eventName}"`)
  }
  const { number, head, base, user } = pullRequest
  const repository = base.repo.full_name
  const mapPath = normalizeMapPath(options.mapPath)
  if (!mapPath) throw new ActionError('path must name the featuremap folder or JSON file')
  const github = createGithub({ apiUrl: options.apiUrl, repository, token: options.token, fetch: options.fetch })

  const baseSha = await github.mergeBase(base.ref, head.sha)
  const before = await readBase(github, baseSha, mapPath)
  const after = await readHead(github, head.sha, mapPath)
  if ('problem' in before) return { status: 'nothing-to-say', reason: before.problem }
  const map = after ?? before.map
  if (!map) return { status: 'nothing-to-say', reason: `there is no map at ${mapPath}` }

  const changes = findMapChanges(before.map, after)
  const hasChanges = changes.screens.length > 0 || changes.texts.length > 0
  const body = formatComment({
    mapPath,
    meta: map.document.meta,
    changes,
    baseSha,
    headSha: head.sha,
    repositoryUrl: `${options.serverUrl}/${repository}`,
  })
  const isReadOnly = head.repo?.full_name !== repository || user?.login === READ_ONLY_AUTHOR
  if (isReadOnly) return hasChanges ? { status: 'read-only', body } : { status: 'nothing-to-say', reason: 'no card changed' }
  return saveComment(github, number, commentMarker(mapPath), body, hasChanges)
}
