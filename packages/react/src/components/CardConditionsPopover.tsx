import type { Card, Meta } from '@featuremap/schema/browser'
import { useLayoutEffect, useRef, useState } from 'react'
import { placeBeside } from '../model/canvas-camera'
import { formatConditionValue } from '../model/conditions'
import type { Rect, Size } from '../model/minimap'
import { ConditionText, MapText } from '../lib/map-text'
import { useViewSettings } from '../lib/view-settings'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'

const POPOVER_WIDTH = 300
const POPOVER_FIELDS = ['who', 'where'] as const

export interface LeavingLine {
  key: string
  label: string
  target: string
}

export interface CardConditionsPopoverProps {
  id: string
  meta: Meta
  card: Card
  leavingLines: readonly LeavingLine[]
  anchor: Rect
  stage: Size
}

export function CardConditionsPopover({ id, meta, card, leavingLines, anchor, stage }: CardConditionsPopoverProps) {
  const t = useViewerText()
  const { areCodesShown, areWhoAndRouteShown } = useViewSettings()
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)

  useLayoutEffect(() => {
    setHeight(ref.current?.offsetHeight ?? 0)
  }, [card, meta, leavingLines])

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
        {areCodesShown && card.code && `${card.code} · `}
        <MapText>{card.title}</MapText>
      </div>
      <dl>
        {POPOVER_FIELDS.filter((field) => field !== 'who' || areWhoAndRouteShown).map((field) => {
          const value = formatConditionValue(card.conditions?.[field], meta)
          return (
            <div
              key={field}
              className="grid grid-cols-[72px_1fr] items-baseline gap-2 border-b border-border/60 px-3 py-1.5 text-[11.5px] last:border-b-0"
            >
              <dt className="text-[10px] font-bold uppercase tracking-[0.04em] text-muted-foreground">
                {t(field)}
              </dt>
              <dd
                className={cn(
                  'leading-snug break-words',
                  value === null && 'italic text-muted-foreground',
                )}
              >
                <ConditionText value={card.conditions?.[field]} meta={meta} />
              </dd>
            </div>
          )
        })}
      </dl>
      {leavingLines.length > 0 && (
        <div className="border-t border-border px-3 py-1.5 text-[11.5px]">
          <div className="text-[10px] font-bold uppercase tracking-[0.04em] text-muted-foreground">{t('readerNext')}</div>
          <ul className="mt-0.5">
            {leavingLines.map(({ key, label, target }) => (
              <li key={key} className="leading-relaxed break-words">
                <span className="font-semibold"><MapText>{label}</MapText></span>
                <span className="text-muted-foreground"> → <MapText>{target}</MapText></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
