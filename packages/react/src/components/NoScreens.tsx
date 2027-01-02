import { AppWindow, SearchX } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAreChecksShown } from '../lib/checks'
import { useViewerText } from '../lib/hooks/use-viewer-text'

export function NoScreens({ isEmpty }: { isEmpty: boolean }): ReactNode {
  const t = useViewerText()
  const areChecksShown = useAreChecksShown()
  const Icon = isEmpty ? AppWindow : SearchX
  return (
    <div data-no-screens="" className="flex flex-col items-center justify-center gap-2 p-8 text-center keep-words">
      <Icon aria-hidden className="size-6 text-muted-foreground" strokeWidth={1.75} />
      <p className="text-sm font-semibold text-foreground">{t(isEmpty ? 'noScreensYet' : 'noMatchingScreens')}</p>
      {!isEmpty && <p className="text-xs text-muted-foreground">{t(areChecksShown ? 'clearFiltersWithChecks' : 'clearFilters')}</p>}
    </div>
  )
}
