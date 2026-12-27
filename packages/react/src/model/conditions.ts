import type { ConditionField, Meta } from '@featuremap/schema/browser'
import { MISSING_FIELD_LABEL } from './agent-context'

export const W5H1_ROWS: ReadonlyArray<{ field: ConditionField; label: string; ko: string }> = [
  { field: 'who', label: 'Who', ko: '누가' },
  { field: 'when', label: 'When', ko: '언제' },
  { field: 'where', label: 'Where', ko: '어디서' },
  { field: 'what', label: 'What', ko: '무엇을' },
  { field: 'why', label: 'Why', ko: '왜' },
  { field: 'how', label: 'How', ko: '어떻게' },
]

export function orderLabels({ label, ko }: { label: string; ko: string }, locale: string | undefined): [string, string] {
  return locale === 'ko' ? [ko, label] : [label, ko]
}

export function formatConditionValue(value: unknown, meta: Meta): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return MISSING_FIELD_LABEL
    return value.map((item) => meta.audiences[String(item)]?.label ?? String(item)).join(', ')
  }
  if (typeof value === 'string' && value.trim().length > 0) return value
  return MISSING_FIELD_LABEL
}
