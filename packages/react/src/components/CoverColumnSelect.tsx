import type { Column } from '@featuremap/schema/browser'
import { Images } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLangOf } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'

const AUTO = 'auto'
const COLUMN_PREFIX = 'column:'

export interface CoverColumnSelectProps {
  columns: readonly Column[]
  columnKey: string | null
  onChange: (columnKey: string | null) => void
  className?: string
}

export function CoverColumnSelect({ columns, columnKey, onChange, className }: CoverColumnSelectProps): ReactNode {
  const t = useViewerText()
  const langOf = useLangOf()
  const shownLabel = columns.find(({ key }) => key === columnKey)?.label ?? t('autoColumn')
  return (
    <Select
      value={columnKey === null ? AUTO : `${COLUMN_PREFIX}${columnKey}`}
      onValueChange={(value) => onChange(value === AUTO ? null : value.slice(COLUMN_PREFIX.length))}
      className="shrink-0"
    >
      <SelectTrigger
        ariaLabel={`${t('coverColumn')}: ${shownLabel}`}
        className={cn(
          'h-8 max-w-[180px] min-w-[104px] gap-1.5 rounded-lg bg-card px-2 text-[12px] font-semibold shadow-xs max-md:min-w-0 max-md:gap-1',
          columnKey === null ? 'border-border-strong' : 'border-primary',
          className,
        )}
      >
        <Images aria-hidden className={cn('size-3.5 shrink-0', columnKey === null ? 'text-muted-foreground' : 'text-primary')} />
        <SelectValue placeholder={shownLabel} className="max-md:hidden" />
      </SelectTrigger>
      <SelectContent className="z-50 min-w-[172px] border border-border bg-popover text-popover-foreground shadow-lg">
        <SelectItem value={AUTO}>{t('autoColumn')}</SelectItem>
        {columns.map(({ key, label }) => (
          <SelectItem key={key} value={`${COLUMN_PREFIX}${key}`} lang={langOf(label)}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
