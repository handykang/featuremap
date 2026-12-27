import type { Card, Meta } from '@featuremap/schema/browser'
import { useLayoutEffect, useRef, useState } from 'react'
import { MISSING_FIELD_LABEL } from '../model/agent-context'
import { placeBeside } from '../model/canvas-camera'
import { formatConditionValue, orderLabels, W5H1_ROWS } from '../model/conditions'
import type { Rect, Size } from '../model/minimap'
import { useLocale } from '../lib/i18n'
import { cn } from '../lib/utils'

const POPOVER_WIDTH = 300
const POPOVER_ROWS = W5H1_ROWS.filter(({ field }) => field === 'who' || field === 'where')

export interface CardConditionsPopoverProps {
  id: string
  meta: Meta
  card: Card
  anchor: Rect
  stage: Size
}

export function CardConditionsPopover({ id, meta, card, anchor, stage }: CardConditionsPopoverProps) {
  const { locale } = useLocale()
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)

  useLayoutEffect(() => {
    setHeight(ref.current?.offsetHeight ?? 0)
  }, [card, meta])

  return (
    <div
      ref={ref}
      id={id}
      role="tooltip"
      data-canvas-ui="true"
      className="pointer-events-none absolute z-30 overflow-hidden rounded-xl border border-border-strong bg-card text-card-foreground shadow-xl"
      style={{ width: POPOVER_WIDTH, ...placeBeside(anchor, { width: POPOVER_WIDTH, height }, stage) }}
    >
      <div className="border-b border-border px-3 py-2 text-[12px] font-semibold">
        {card.code ? `${card.code} · ${card.title}` : card.title}
      </div>
      <dl>
        {POPOVER_ROWS.map((row) => {
          const { field } = row
          const [label, sublabel] = orderLabels(row, locale)
          const value = formatConditionValue(card.conditions?.[field], meta)
          return (
            <div
              key={field}
              className="grid grid-cols-[72px_1fr] items-baseline gap-2 border-b border-border/60 px-3 py-1.5 text-[11.5px] last:border-b-0"
            >
              <dt className="text-[10px] font-bold uppercase tracking-[0.04em] text-muted-foreground">
                {label} <span className="font-medium normal-case">{sublabel}</span>
              </dt>
              <dd
                className={cn(
                  'leading-snug break-words',
                  value === MISSING_FIELD_LABEL && 'italic text-muted-foreground',
                )}
              >
                {value}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}
