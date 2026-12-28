import type { ReactNode } from 'react'
import type { Card, Column, View } from '@featuremap/schema/browser'
import { Check, CreditCard, Lock, Package, Search, ShoppingBag, Sparkles, UserCheck } from 'lucide-react'
import { cn } from '../lib/utils'
import { sourceCardId } from '../model/story-flow'

export interface WireframeMockProps {
  card: Card
  column: Column
  view: View | null | undefined
  versionLabel?: string
  compact?: boolean
  tone?: 'default' | 'before' | 'after'
  className?: string
}

function headerText(column: Column, view: View | null | undefined, versionLabel?: string): string {
  if (column.kind === 'figma') {
    return view?.node ? `Node ${view.node}` : 'Frame · 390×844'
  }
  if (column.kind === 'app') {
    return versionLabel ? `App · ${versionLabel}` : '9:41 · Native'
  }
  return view?.path ?? (versionLabel ? `Web · ${versionLabel}` : 'Web')
}

function SurfaceChrome({
  left,
  right,
  isFigma,
  tone,
  compact,
  children,
  className,
}: {
  left: string
  right: string
  isFigma: boolean
  tone: 'default' | 'before' | 'after'
  compact: boolean
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'relative flex w-full flex-col justify-between overflow-hidden rounded-lg border text-left',
        compact ? 'h-[82px] gap-1 px-2 py-1.5' : 'h-[118px] gap-2 p-2.5',
        isFigma
          ? 'border-violet-200/80 bg-violet-50/60 dark:border-violet-400/20 dark:bg-violet-950/25'
          : 'border-border bg-card dark:bg-[#0d0f14]',
        tone === 'before' && 'border-border-strong bg-muted/60 dark:bg-[#101219]',
        tone === 'after' && 'border-indigo-300/70 bg-indigo-50/30 dark:border-indigo-400/35 dark:bg-[#121728]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-1 font-mono text-[9px] text-muted-foreground">
        <span className="truncate">{left}</span>
        <span className="shrink-0 opacity-80">{right}</span>
      </div>
      <div className={cn('flex flex-1 flex-col justify-between', compact ? 'gap-1' : 'gap-1.5')}>{children}</div>
    </div>
  )
}

function renderCardBody(card: Card, compact: boolean) {
  const id = sourceCardId(card.id)
  const hasSheet = (card.conditions?.how ?? '').toLowerCase().includes('sheet')
  const hasProviderGuard = Boolean(card.conditions?.ifBlocked)
  const isDeprecated = card.lifecycle?.status === 'deprecated'

  if (id === 'login-form') {
    return (
      <>
        <div className="space-y-1">
          <div className="h-3.5 rounded border border-border bg-muted/80 px-1.5 text-[8px] leading-[14px] text-muted-foreground">
            member@shopfront.app
          </div>
          {!compact && (
            <div className="flex h-3.5 items-center justify-between rounded border border-border bg-muted/80 px-1.5 text-[8px] text-muted-foreground">
              <span>••••••••</span>
              <Lock className="size-2.5 opacity-60" />
            </div>
          )}
        </div>
        <div className={cn('flex items-center justify-center rounded bg-zinc-900 text-[8.5px] font-semibold text-white dark:bg-indigo-500', compact ? 'h-4' : 'h-4.5')}>
          Sign in
        </div>
      </>
    )
  }

  if (id === 'login-error') {
    return (
      <>
        <div className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[8px] font-semibold text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300">
          Invalid email or password
        </div>
        {!compact && (
          <div className="h-3 rounded border border-border bg-muted/70 px-1.5 text-[7.5px] leading-[12px] text-muted-foreground">
            {isDeprecated ? 'Legacy banner (deprecated)' : 'Retry email or reset'}
          </div>
        )}
        <div className="flex h-4 items-center justify-center rounded border border-border-strong bg-background text-[8.5px] font-medium text-foreground">
          Try again
        </div>
      </>
    )
  }

  if (id === 'login-social') {
    return (
      <>
        <div className="flex items-center justify-center gap-1 rounded border border-border bg-muted/60 py-0.5 text-[8px] font-medium text-foreground">
          <Sparkles className="size-2.5 text-indigo-500" />
          Continue with Apple
        </div>
        <div className="flex items-center justify-center gap-1 rounded border border-border bg-muted/60 py-0.5 text-[8px] font-medium text-foreground">
          <UserCheck className="size-2.5 text-sky-500" />
          {hasProviderGuard ? 'Active providers only' : 'Continue with Google'}
        </div>
      </>
    )
  }

  if (id === 'product-list') {
    return (
      <>
        <div className="flex h-3.5 items-center gap-1 rounded border border-border bg-muted/70 px-1.5 text-[8px] text-muted-foreground">
          <Search className="size-2.5" />
          Browse catalog
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded border border-border bg-muted/60 p-1">
            <div className={cn('rounded-sm bg-gradient-to-br from-indigo-200/70 to-sky-200/70 dark:from-indigo-500/30 dark:to-sky-500/20', compact ? 'h-3' : 'h-4')} />
            <div className="mt-1 h-1.5 w-3/4 rounded bg-foreground/20" />
          </div>
          <div className="rounded border border-border bg-muted/60 p-1">
            <div className={cn('rounded-sm bg-gradient-to-br from-emerald-200/70 to-teal-200/70 dark:from-emerald-500/30 dark:to-teal-500/20', compact ? 'h-3' : 'h-4')} />
            <div className="mt-1 h-1.5 w-2/3 rounded bg-foreground/20" />
          </div>
        </div>
      </>
    )
  }

  if (id === 'product-detail') {
    const hasUpdatedShot = Boolean(card.views?.web?.image)
    return (
      <>
        <div className={cn('flex items-center', compact ? 'gap-1.5' : 'gap-2')}>
          <div
            className={cn(
              'flex shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-sky-100 to-indigo-100 text-indigo-600 dark:from-indigo-500/25 dark:to-sky-500/20 dark:text-indigo-300',
              compact ? 'size-6' : 'size-8',
            )}
          >
            <Package className={compact ? 'size-3' : 'size-4'} />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className={cn('w-16 rounded bg-foreground/25', compact ? 'h-1.5' : 'h-2')} />
            <div className="text-[7.5px] font-semibold leading-none text-emerald-700 dark:text-emerald-300">
              {hasUpdatedShot ? 'v2 gallery · $128' : 'In stock · $128'}
            </div>
          </div>
        </div>
        <div
          className={cn(
            'flex items-center justify-center rounded bg-zinc-900 text-[8px] font-semibold text-white dark:bg-indigo-500',
            compact ? 'h-4' : 'h-4.5',
          )}
        >
          Add to cart
        </div>
      </>
    )
  }

  if (id === 'cart') {
    return (
      <>
        <div className="flex items-center justify-between rounded border border-border bg-muted/70 px-1.5 py-1 text-[8px]">
          <span className="inline-flex items-center gap-1 font-medium text-foreground">
            <ShoppingBag className="size-2.5 text-muted-foreground" />
            2 items
          </span>
          <span className="font-mono font-semibold tabular-nums text-foreground">$128.00</span>
        </div>
        <div className={cn('flex items-center justify-center rounded bg-zinc-900 text-[8.5px] font-semibold text-white dark:bg-indigo-500', compact ? 'h-4' : 'h-4.5')}>
          Checkout
        </div>
      </>
    )
  }

  if (id === 'payment') {
    return (
      <div
        className={cn(
          'flex flex-1 flex-col justify-between rounded-md border p-1.5',
          hasSheet
            ? 'border-indigo-300/80 bg-indigo-50/70 shadow-sm dark:border-indigo-400/40 dark:bg-indigo-500/12'
            : 'border-border bg-muted/40',
        )}
      >
        <div className="flex items-center justify-between text-[8px] font-medium text-foreground">
          <span className="inline-flex items-center gap-1">
            <CreditCard className="size-2.5 text-indigo-500" />
            {hasSheet ? 'Payment sheet' : 'Full-page form'}
          </span>
          <span className="font-mono text-[7.5px] text-muted-foreground">•••• 4242</span>
        </div>
        <div className="flex h-4 items-center justify-center rounded bg-indigo-600 text-[8.5px] font-semibold text-white dark:bg-indigo-500">
          Pay $128.00
        </div>
      </div>
    )
  }

  if (id === 'order-complete') {
    return (
      <>
        <div className={cn('mx-auto flex items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300', compact ? 'size-5' : 'size-6')}>
          <Check className={compact ? 'size-3 stroke-[2.6]' : 'size-3.5 stroke-[2.6]'} />
        </div>
        <div className="text-center text-[8.5px] font-semibold text-foreground">Order confirmed</div>
        <div className="flex h-4 items-center justify-center rounded bg-emerald-600 text-[8.5px] font-semibold text-white dark:bg-emerald-500">
          Track delivery
        </div>
      </>
    )
  }

  if (id === 'admin-order-list') {
    return (
      <>
        <div className="space-y-1">
          <div className="flex items-center justify-between rounded border border-violet-200/80 bg-violet-50/60 px-1.5 py-0.5 text-[7.5px] dark:border-violet-400/25 dark:bg-violet-500/10">
            <span className="font-mono font-semibold text-violet-700 dark:text-violet-300">#SF-8421</span>
            <span className="text-emerald-700 dark:text-emerald-300">Paid</span>
          </div>
          {!compact && (
            <div className="flex items-center justify-between rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[7.5px]">
              <span className="font-mono text-muted-foreground">#SF-8420</span>
              <span className="text-amber-700 dark:text-amber-300">Pending</span>
            </div>
          )}
        </div>
        <div className="flex h-4 items-center justify-center rounded border border-border-strong bg-background text-[8px] font-medium text-foreground">
          Update status
        </div>
      </>
    )
  }

  return (
    <>
      <div className="space-y-1">
        <div className="h-2 w-2/3 rounded bg-foreground/20" />
        <div className="h-3 rounded border border-border bg-muted/70" />
        {!compact && <div className="h-2 w-1/2 rounded bg-foreground/10" />}
      </div>
      <div className="flex h-4 items-center justify-center rounded bg-primary/90 text-[8.5px] font-semibold text-primary-foreground">
        {card.code ?? 'Open'}
      </div>
    </>
  )
}

export function WireframeMock({
  card,
  column,
  view,
  versionLabel,
  compact = false,
  tone = 'default',
  className,
}: WireframeMockProps): ReactNode {
  const isFigma = column.kind === 'figma'
  const rightTag =
    card.lifecycle?.status === 'draft'
      ? 'Draft'
      : card.lifecycle?.status === 'deprecated'
        ? 'Deprecated'
        : view?.checkedAt
          ? view.checkedAt.slice(5)
          : column.short ?? column.label

  return (
    <SurfaceChrome
      left={headerText(column, view, versionLabel)}
      right={rightTag}
      isFigma={isFigma}
      tone={tone}
      compact={compact}
      className={className}
    >
      {renderCardBody(card, compact)}
    </SurfaceChrome>
  )
}
