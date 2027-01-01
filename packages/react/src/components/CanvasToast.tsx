import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../lib/utils'

export function CanvasToastArea({ children }: { children: ReactNode }): ReactNode {
  return (
    <div
      role="status"
      data-canvas-ui="true"
      className="pointer-events-none absolute inset-x-4 bottom-[172px] z-40 flex justify-center @min-[900px]:bottom-[116px] @min-[1100px]:bottom-[72px]"
    >
      {children}
    </div>
  )
}

export function CanvasToast({ className, ...props }: ComponentProps<'div'>): ReactNode {
  return (
    <div
      {...props}
      className={cn(
        'pointer-events-auto flex min-h-10 max-w-full items-center gap-3 rounded-xl bg-foreground px-4 text-[12.5px] font-medium text-background shadow-xl',
        className,
      )}
    />
  )
}
