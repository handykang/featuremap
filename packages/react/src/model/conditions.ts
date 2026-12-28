import type { Meta } from '@featuremap/schema/browser'

export const W5H1_FIELDS = ['who', 'when', 'where', 'what', 'why', 'how'] as const

export function formatConditionValue(value: unknown, meta: Meta): string | null {
  if (Array.isArray(value)) {
    if (value.length === 0) return null
    return value.map((item) => meta.audiences[String(item)]?.label ?? String(item)).join(', ')
  }
  if (typeof value === 'string' && value.trim().length > 0) return value
  return null
}
