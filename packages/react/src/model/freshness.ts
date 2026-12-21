export interface FreshnessStatus {
  daysOld: number
  isStale: boolean
}

const MS_PER_DAY = 86_400_000

function parseIsoUtcDate(dateText: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const timestamp = Date.UTC(year, month - 1, day)
  const verified = new Date(timestamp)
  if (
    verified.getUTCFullYear() !== year ||
    verified.getUTCMonth() !== month - 1 ||
    verified.getUTCDate() !== day
  ) {
    return null
  }
  return timestamp
}

export function evaluateFreshness(
  checkedAt: string | undefined,
  staleAfterDays: number,
  now: Date,
): FreshnessStatus | null {
  if (!checkedAt) return null
  const checkedMs = parseIsoUtcDate(checkedAt)
  if (checkedMs === null) return null
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const daysOld = Math.max(0, Math.floor((todayUtc - checkedMs) / MS_PER_DAY))
  return {
    daysOld,
    isStale: daysOld > staleAfterDays,
  }
}

export function latestCheckedDate(
  views: Record<string, { checkedAt?: string } | null | undefined> | undefined,
): string | undefined {
  if (!views) return undefined
  const dates = Object.values(views)
    .map((view) => view?.checkedAt)
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .sort()
  return dates.at(-1)
}
