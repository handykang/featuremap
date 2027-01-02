import { formatIssue, type Language, type ValidationIssue } from '@featuremap/schema/browser'
import { CloudOff, FileWarning } from 'lucide-react'
import type { ReactNode } from 'react'
import type { BundlePayload } from './bundle'
import { PAGE_TEXT } from './page-language'

const CENTERED = 'flex h-full flex-col items-center justify-center gap-5 p-6'

export function PageLoading({ language }: { language: Language }): ReactNode {
  return (
    <div role="status" className={`${CENTERED} fm-page-loading`}>
      <span aria-hidden className="flex gap-1.5">
        {[0, 1, 2].map((step) => (
          <span key={step} className="h-5 w-8 rounded-md border border-border-strong bg-card" style={{ animationDelay: `${step * 160}ms` }} />
        ))}
      </span>
      <span className="text-[13px] text-muted-foreground">{PAGE_TEXT[language].loading}</span>
    </div>
  )
}

export type FailedPayload = Extract<BundlePayload, { ok: false }>

const titleOf = ({ issues, isUnreachable }: FailedPayload, language: Language) =>
  isUnreachable ? PAGE_TEXT[language].unreachable : PAGE_TEXT[language].issues(issues.length)

export interface PageProblemProps {
  language: Language
  problem: FailedPayload
  isRetrying: boolean
  onRetry: () => void
}

export function PageProblem({ language, problem, isRetrying, onRetry }: PageProblemProps): ReactNode {
  const Icon = problem.isUnreachable ? CloudOff : FileWarning
  return (
    <main role="alert" className={CENTERED}>
      <Icon aria-hidden className="size-7 text-muted-foreground" strokeWidth={1.75} />
      <h1 className="keep-words text-center text-[17px] font-semibold tracking-tight text-foreground">{titleOf(problem, language)}</h1>
      <IssueList issues={problem.issues} className={`max-h-[50vh] max-w-2xl overflow-y-auto text-xs text-muted-foreground ${problem.isUnreachable ? 'text-center' : ''}`} />
      {problem.isUnreachable && (
        <button
          type="button"
          aria-disabled={isRetrying}
          onClick={isRetrying ? undefined : onRetry}
          className="inline-flex h-10 cursor-pointer items-center rounded-xl bg-primary px-4 text-[13px] font-semibold text-primary-foreground outline-none transition-[filter,scale] duration-150 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.97] aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          {isRetrying ? PAGE_TEXT[language].loading : PAGE_TEXT[language].retry}
        </button>
      )}
    </main>
  )
}

export function PageProblemNotice({ language, problem }: { language: Language; problem: FailedPayload }): ReactNode {
  return (
    <div
      role="alert"
      className="fixed right-4 bottom-4 z-50 max-w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-900 shadow-xl dark:border-rose-500/40 dark:bg-rose-950 dark:text-rose-100"
    >
      <p className="text-xs font-bold">{titleOf(problem, language)}</p>
      <IssueList issues={problem.issues} className="mt-1 max-h-[40vh] overflow-y-auto text-[11px]" />
    </div>
  )
}

function IssueList({ issues, className }: { issues: readonly ValidationIssue[]; className: string }) {
  return (
    <ul className={`font-mono break-words whitespace-pre-wrap ${className}`}>
      {issues.map((issue, index) => (
        <li key={index}>{formatIssue(issue)}</li>
      ))}
    </ul>
  )
}
