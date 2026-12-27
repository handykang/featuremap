import type { ReactNode } from 'react'
import { Layers } from 'lucide-react'
import { cn } from '../lib/utils'

export interface BrandLink {
  href: string
  label: string
}

const LAYOUT = 'flex shrink-0 items-center gap-2'

export function Brand({ link, className }: { link?: BrandLink; className?: string }): ReactNode {
  const mark = (
    <>
      <div className="grid size-7 shrink-0 place-items-center rounded-lg bg-zinc-900 text-white shadow-sm dark:bg-gradient-to-br dark:from-indigo-500 dark:to-sky-400">
        <Layers className="size-4" />
      </div>
      <span className="text-[14px] font-bold tracking-tight text-foreground whitespace-nowrap">
        featuremap
      </span>
    </>
  )

  if (!link) return <div className={cn(LAYOUT, className)} data-testid="brand">{mark}</div>
  return (
    <a
      href={link.href}
      aria-label={link.label}
      title={link.label}
      data-testid="brand"
      className={cn(
        LAYOUT,
        '-m-1 rounded-lg p-1 outline-none transition-opacity hover:opacity-75 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        className,
      )}
    >
      {mark}
    </a>
  )
}
