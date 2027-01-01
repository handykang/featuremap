export interface CliIo {
  stdout: (text: string) => void
  stderr: (text: string) => void
  now: () => Date
  cwd: string
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UsageError'
  }
}

export type OutputFormat = 'json' | 'md'

export function parseFormat(value: string | undefined, fallback: OutputFormat): OutputFormat {
  if (value === undefined) return fallback
  if (value === 'json' || value === 'md') return value
  throw new UsageError(`--format must be "json" or "md" (got "${value}")`)
}

export function requirePath(positionals: string[], command: string): string {
  const [target, ...rest] = positionals
  if (!target) throw new UsageError(`featuremap ${command}: missing <path>`)
  if (rest.length > 0) throw new UsageError(`featuremap ${command}: unexpected argument "${rest[0]}"`)
  return target
}

export function formatDate(date: Date): string {
  const twoDigits = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`
}

export function assertHttpUrl(value: string | undefined, command: string): void {
  if (value === undefined || (URL.canParse(value) && /^https?:$/.test(new URL(value).protocol))) return
  throw new UsageError(`featuremap ${command}: --base-url must be an http(s) URL (got "${value}")`)
}

export function parseTheme(value: string): 'light' | 'dark' {
  if (value === 'light' || value === 'dark') return value
  throw new UsageError(`--theme must be "light" or "dark" (got "${value}")`)
}
