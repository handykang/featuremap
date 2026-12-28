import { summarizeCardChecks, type Flow, type ScenarioVerdict, type ShownCheck, type ShownChecks } from '@featuremap/schema/browser'

const NO_CHECKS: readonly ShownCheck[] = []

export type CheckMark = ScenarioVerdict | 'stale' | 'unknownFreshness'

const MARKS_IN_ORDER: readonly CheckMark[] = ['failed', 'blocked', 'unverified', 'stale', 'unknownFreshness', 'passed']
const PROBLEMS: ReadonlySet<CheckMark> = new Set<CheckMark>(['failed', 'blocked', 'unverified', 'stale'])

export function countCheckMarks(checks: readonly ShownCheck[]): Array<{ mark: CheckMark; count: number }> {
  const summary = summarizeCardChecks(checks)
  return MARKS_IN_ORDER.map((mark) => ({ mark, count: summary[mark] })).filter(({ count }) => count > 0)
}

export function findWorstMark(checks: readonly ShownCheck[]): CheckMark | undefined {
  return countCheckMarks(checks).find(({ mark }) => PROBLEMS.has(mark))?.mark
}

export function checksOfCard(checks: ShownChecks, cardId: string): readonly ShownCheck[] {
  return (Object.hasOwn(checks, cardId) && checks[cardId]) || NO_CHECKS
}

export function listProblemCards(checks: ShownChecks, flows: readonly Flow[]): ReadonlySet<string> {
  const hasProblem = (cardId: string) => findWorstMark(checksOfCard(checks, cardId)) !== undefined
  return new Set(flows.flatMap(({ cards }) => cards.map(({ id }) => id)).filter(hasProblem))
}

export function formatRunTime(ranAt: string, locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(ranAt))
}
