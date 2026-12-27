import { ArrowUpRight } from 'lucide-react'
import type { ReactNode } from 'react'

interface FeatureSectionProps {
  id: string
  label: string
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
}

function Connector({ label }: { label: string }) {
  return (
    <div className="connector">
      <span aria-hidden="true" className="connector-out" />
      <span aria-hidden="true" className="connector-in" />
      <svg aria-hidden="true" viewBox="0 0 10 8" className="connector-arrow">
        <path d="M0 0h10L5 8z" fill="currentColor" />
      </svg>
      <p className="connector-label">{label}</p>
    </div>
  )
}

export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="more-link">
      {children}
      <ArrowUpRight aria-hidden="true" className="size-4" strokeWidth={1.75} />
    </a>
  )
}

export function FeatureSection({ id, label, title, description, action, children }: FeatureSectionProps) {
  const titleId = `${id}-title`
  return (
    <section id={id} aria-labelledby={titleId} className="scroll-mt-20">
      <Connector label={label} />
      <div className="mb-9 max-w-[680px] sm:mb-12">
        <h2 id={titleId} className="section-title">{title}</h2>
        {description && <p className="lead mt-4">{description}</p>}
        {action && <div className="mt-5">{action}</div>}
      </div>
      {children}
    </section>
  )
}
