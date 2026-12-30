import { Component } from 'lucide-react'
import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'

export function ReusedMark({ isLabelKept = true, className }: { isLabelKept?: boolean; className?: string }): ReactNode {
  const t = useViewerText()
  return (
    <span
      data-reused-mark=""
      className={cn(
        'inline-flex shrink-0 items-center gap-[0.35em] rounded-md bg-secondary-foreground px-[0.45em] py-[0.2em] leading-tight font-bold whitespace-nowrap text-background',
        className,
      )}
    >
      <Component aria-hidden className="size-[1.1em]" strokeWidth={2.25} />
      <span className={isLabelKept ? undefined : 'group-data-[zoom=tiny]/world:sr-only group-data-[zoom=micro]/world:sr-only'}>{t('reused')}</span>
    </span>
  )
}
