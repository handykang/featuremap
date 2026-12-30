import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/utils'
import { Switch } from '../ui/switch'

export function Option({ label, isOn, onChange }: { label: string; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium">
      <Switch
        checked={isOn}
        onCheckedChange={onChange}
        ariaLabel={label}
        className="[&_button]:h-4 [&_button]:w-7 [&_button]:px-0.5 [&_button>div]:size-3"
      />
      <span aria-hidden>{label}</span>
    </span>
  )
}

export function ExportButton({
  icon: Icon,
  label,
  isPrimary = false,
  isDisabled = false,
  onClick,
}: {
  icon: LucideIcon
  label: string
  isPrimary?: boolean
  isDisabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-semibold outline-none transition-[background-color,opacity,scale] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.97] disabled:opacity-40',
        isPrimary
          ? 'bg-primary text-primary-foreground'
          : 'border border-border bg-card text-secondary-foreground hover:bg-muted',
      )}
    >
      <Icon className="size-3.5" />
      {label}
    </button>
  )
}
