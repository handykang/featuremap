export function AppButton({ label, href }: { label: string; href: string }) {
  return (
    <a
      href={href}
      className="inline-flex h-9 items-center rounded-xl border border-border-strong px-3.5 text-[13px] font-semibold text-foreground outline-none transition-[background-color,scale] duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] pointer-coarse:h-10 max-sm:max-w-36 max-sm:px-3"
    >
      <span className="truncate">{label}</span>
    </a>
  )
}
