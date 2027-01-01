import { listUsePlaces, type Flow, type UsePlace } from '@featuremap/schema/browser'
import { ChevronDown, CornerDownRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { JoinedMapTexts, MapText } from '../lib/map-text'
import { cn } from '../lib/utils'
import type { UseRef } from '../model/deep-link'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu'

export const LANE_CHIP =
  'inline-flex max-w-full cursor-pointer items-center gap-[0.35em] rounded-md border border-border bg-card px-[0.5em] py-[0.15em] leading-tight font-semibold text-secondary-foreground outline-none transition-colors hover:border-border-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'

function firstPlaceInEachFlow(places: readonly UsePlace[]): UsePlace[] {
  return [...new Map([...places].reverse().map((place) => [place.flow.id, place])).values()].reverse()
}

export function UsedIn({
  hostFlows,
  sourceFlowId,
  className,
  isShrunk = false,
  onOpenUse,
}: {
  hostFlows: readonly Flow[]
  sourceFlowId: string
  className?: string
  isShrunk?: boolean
  onOpenUse: (place: UseRef) => void
}): ReactNode {
  const t = useViewerText()
  const places = firstPlaceInEachFlow(listUsePlaces(hostFlows, sourceFlowId))
  const [first] = places
  if (!first) return null
  const open = ({ flow, use }: UsePlace) => onOpenUse({ flowId: flow.id, useId: use.id })

  if (places.length === 1) {
    return (
      <button type="button" data-canvas-ui="true" data-used-in="" className={cn(LANE_CHIP, className)} onClick={() => open(first)}>
        <CornerDownRight aria-hidden className="size-[1.1em] shrink-0" />
        <span className="shrink-0 font-medium text-muted-foreground">{t('usedIn')}</span>
        <span className="min-w-0 truncate">
          <MapText>{first.flow.title}</MapText>
        </span>
      </button>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <button type="button" data-canvas-ui="true" data-used-in="" className={cn(LANE_CHIP, className, isShrunk && 'min-w-[5em]')}>
          <CornerDownRight aria-hidden className="size-[1.1em] shrink-0" />
          <span className={cn('font-medium text-muted-foreground', isShrunk ? 'min-w-0 truncate' : 'shrink-0')}>{t('usedIn')}</span>
          <span className="tabular-nums">{places.length}</span>
          <ChevronDown aria-hidden className="size-[1em] shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[260px] max-w-[calc(100vw-24px)] bg-popover">
        {places.map((place) => (
          <DropdownMenuItem key={place.flow.id} textValue={place.flow.title} onSelect={() => open(place)}>
            <span className="min-w-0 truncate">
              <JoinedMapTexts texts={[place.flow.group, place.flow.title].filter((text) => text !== undefined)} separator=" · " />
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
