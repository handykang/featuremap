export interface ValidationIssue {
  path: string
  message: string
  file?: string
}

export class FeatureMapValidationError extends Error {
  readonly issues: ValidationIssue[]

  constructor(issues: ValidationIssue[]) {
    super(formatIssues(issues))
    this.name = 'FeatureMapValidationError'
    this.issues = issues
  }
}

export function formatIssue(issue: ValidationIssue): string {
  const location = [issue.file, issue.path].filter(Boolean).join(': ')
  return location ? `${location} — ${issue.message}` : issue.message
}

export function formatIssues(issues: ValidationIssue[]): string {
  return issues.map(formatIssue).join('\n')
}

export function formatPath(segments: ReadonlyArray<PropertyKey>): string {
  return segments.reduce<string>((path, segment) => {
    if (typeof segment === 'number') return `${path}[${segment}]`
    const key = String(segment)
    return path === '' ? key : `${path}.${key}`
  }, '')
}
