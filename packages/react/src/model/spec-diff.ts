import { CONDITION_FIELDS, type Card, type CardChange, type ConditionField } from '@featuremap/schema/browser'
import type { FileDiffLine } from '../ui/file-diff'

export interface ConditionFieldDiff {
  field: ConditionField
  before: unknown
  after: unknown
}

export function buildConditionFieldDiffs(
  cardChange: CardChange | undefined,
): ReadonlyMap<ConditionField, ConditionFieldDiff> {
  const map = new Map<ConditionField, ConditionFieldDiff>()
  if (!cardChange?.conditions) return map
  for (const field of CONDITION_FIELDS) {
    const change = cardChange.conditions[field]
    if (change) {
      map.set(field, { field, before: change.before, after: change.after })
    }
  }
  return map
}

function toJsonLines(value: unknown): string[] {
  return JSON.stringify(value ?? {}, null, 2).split('\n')
}

export function buildCardFileDiffLines(
  cardChange: CardChange | undefined,
  baseCard: Card | undefined,
  targetCard: Card | undefined,
): FileDiffLine[] {
  if (!cardChange) return []

  if (cardChange.type === 'added' && targetCard) {
    return toJsonLines(targetCard).map((content, index) => ({
      id: `add-${index + 1}`,
      type: 'added' as const,
      newLine: index + 1,
      content,
    }))
  }

  if (cardChange.type === 'removed' && baseCard) {
    return toJsonLines(baseCard).map((content, index) => ({
      id: `rem-${index + 1}`,
      type: 'removed' as const,
      oldLine: index + 1,
      content,
    }))
  }

  const beforeLines = toJsonLines(baseCard)
  const afterLines = toJsonLines(targetCard)
  const max = Math.max(beforeLines.length, afterLines.length)
  const lines: FileDiffLine[] = []
  let oldCursor = 1
  let newCursor = 1

  for (let i = 0; i < max; i += 1) {
    const before = beforeLines[i]
    const after = afterLines[i]
    if (before === after && before !== undefined) {
      lines.push({
        id: `ctx-${i}-${oldCursor}`,
        type: 'context',
        oldLine: oldCursor,
        newLine: newCursor,
        content: before,
      })
      oldCursor += 1
      newCursor += 1
      continue
    }
    if (before !== undefined) {
      lines.push({
        id: `del-${i}-${oldCursor}`,
        type: 'removed',
        oldLine: oldCursor,
        content: before,
      })
      oldCursor += 1
    }
    if (after !== undefined) {
      lines.push({
        id: `ins-${i}-${newCursor}`,
        type: 'added',
        newLine: newCursor,
        content: after,
      })
      newCursor += 1
    }
  }
  return lines
}

export function formatDiffCopyText(lines: FileDiffLine[]): string {
  return lines
    .map((line) => {
      const prefix = line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '
      return `${prefix} ${line.content}`
    })
    .join('\n')
}
