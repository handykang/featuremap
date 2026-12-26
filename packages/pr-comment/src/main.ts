import { appendFile, readFile } from 'node:fs/promises'
import { ActionError, run, type PullRequestEvent, type RunResult } from './run.js'

const env = (name: string): string => process.env[name] ?? ''

function toCommandText(text: string): string {
  return text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
}

const print = (command: 'notice' | 'error', text: string) => process.stdout.write(`::${command}::${toCommandText(text)}\n`)

const MESSAGES: Record<Exclude<RunResult['status'], 'nothing-to-say'>, string> = {
  created: 'featuremap: commented the changed screens',
  updated: 'featuremap: updated the comment',
  'already-up-to-date': 'featuremap: the comment is already up to date',
  'read-only': 'featuremap: pull requests from forks and Dependabot cannot be commented on. See the job summary instead',
}

try {
  const result = await run({
    eventName: env('GITHUB_EVENT_NAME'),
    event: JSON.parse(await readFile(env('GITHUB_EVENT_PATH'), 'utf8')) as PullRequestEvent,
    mapPath: env('INPUT_PATH'),
    token: env('INPUT_TOKEN'),
    apiUrl: env('GITHUB_API_URL'),
    serverUrl: env('GITHUB_SERVER_URL'),
    fetch,
  })
  print('notice', result.status === 'nothing-to-say' ? `featuremap: no comment, ${result.reason}` : MESSAGES[result.status])
  if ('body' in result && env('GITHUB_STEP_SUMMARY')) await appendFile(env('GITHUB_STEP_SUMMARY'), `${result.body}\n`)
} catch (error) {
  print('error', `featuremap: ${error instanceof ActionError || error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
