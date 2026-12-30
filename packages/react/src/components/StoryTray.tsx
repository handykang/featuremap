import type { Meta } from '@featuremap/schema/browser'
import { Braces, Check, Route, Trash2, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Storyline } from '../lib/hooks/use-storyline'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { DELIVERY_TEXT, copyTextOrSave, type Delivery } from '../lib/deliver'
import { formatStoryJson, type StoryStep } from '../model/storyline'
import { SortableList, SortableListGroup, SortableListHandle, SortableListItem } from '../ui/sortable-list'
import { Tooltip } from '../ui/tooltip'
import { TinyCover } from './TinyCover'

export interface StoryTrayProps {
  meta: Meta
  storyline: Storyline
  titleInMap?: (step: StoryStep) => string
  className?: string
  resolveImageUrl?: (path: string) => string
  onShowStep: (step: StoryStep) => void
}

export function StoryTray({ meta, storyline, titleInMap, className, resolveImageUrl, onShowStep }: StoryTrayProps) {
  const t = useViewerText()
  const { steps, nextPick, announcement } = storyline
  const isPathArmed = nextPick === 'path'
  const wasDragged = useRef(false)
  const stripRef = useRef<HTMLDivElement>(null)
  const previousCount = useRef(steps.length)

  useEffect(() => {
    const strip = stripRef.current?.firstElementChild
    if (strip && steps.length > previousCount.current) strip.scrollLeft = strip.scrollWidth
    previousCount.current = steps.length
  }, [steps.length])

  const storyJson = formatStoryJson(steps, titleInMap)
  const [delivered, setDelivered] = useState<{ json: string; delivery: Delivery } | null>(null)
  const delivery = delivered?.json === storyJson ? delivered.delivery : null
  const copyJson = async () => setDelivered({ json: storyJson, delivery: await copyTextOrSave(storyJson, 'storyline.json', 'application/json') })

  return (
    <section
      aria-label={t('storyline')}
      data-canvas-ui="true"
      className={cn(
        'glass pointer-events-auto flex h-[76px] max-w-full cursor-default items-center gap-1.5 rounded-2xl p-1.5',
        className,
      )}
    >
      {steps.length === 0 ? (
        <p className="px-3 text-[12.5px] font-medium text-muted-foreground">{t('pickCards')}</p>
      ) : (
        <div ref={stripRef} className="flex min-w-0 flex-1">
          <SortableList
            axis="x"
            items={steps}
            onItemsChange={(next) => storyline.setOrder(next.map(({ id }) => id))}
            getItemLabel={({ card }) => card.title}
            label={t('storylineSteps')}
            className="scrollbar-hide w-auto max-w-none min-w-0 flex-1 overflow-x-auto overscroll-x-contain"
          >
            <SortableListGroup className="flex w-max gap-1.5 space-y-0 p-0.5">
              {steps.map((step, index) => (
                <SortableListItem
                  key={step.id}
                  id={step.id}
                  onDragStart={() => {
                    wasDragged.current = true
                  }}
                  onDragEnd={() => {
                    setTimeout(() => {
                      wasDragged.current = false
                    })
                  }}
                  className="group w-[76px] flex-col gap-0.5 rounded-lg border-0 bg-transparent p-0"
                >
                  <SortableListHandle
                    onClick={() => {
                      if (!wasDragged.current) onShowStep(step)
                    }}
                    className="relative h-10 w-full overflow-hidden rounded-lg border border-border bg-muted font-mono text-[11px] font-semibold hover:bg-muted"
                  >
                    <TinyCover meta={meta} card={step.card} resolveImageUrl={resolveImageUrl} className="absolute inset-0 size-full" />
                    <span className="absolute bottom-0.5 left-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 font-sans text-[10px] font-bold tabular-nums text-primary-foreground">
                      {index + 1}
                    </span>
                  </SortableListHandle>
                  <span className="w-full truncate text-center text-[10.5px] font-medium text-secondary-foreground">
                    <MapText>{step.card.title}</MapText>
                  </span>
                  <button
                    type="button"
                    aria-label={t('removeStep', { title: step.card.title })}
                    onClick={() => storyline.pick(step.id, 'one')}
                    className="absolute top-0.5 right-0.5 grid size-5 cursor-pointer place-items-center rounded-full border border-border bg-card text-secondary-foreground outline-none hover:bg-muted focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-7 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
                  >
                    <X className="size-3" />
                  </button>
                </SortableListItem>
              ))}
            </SortableListGroup>
          </SortableList>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-0.5">
        <TrayButton
          icon={Route}
          label={t('addPath')}
          hint={t('shiftClick')}
          isPressed={isPathArmed}
          isUnavailable={steps.length === 0}
          onClick={() => storyline.setNextPick(isPathArmed ? 'one' : 'path')}
        />
        <TrayButton
          icon={delivery === 'copied' ? Check : Braces}
          label={t(delivery ? DELIVERY_TEXT[delivery] : 'copyStoryJson')}
          isUnavailable={steps.length === 0}
          onClick={() => void copyJson()}
        />
        <TrayButton
          icon={Trash2}
          label={t('clearStoryline')}
          isUnavailable={steps.length === 0}
          onClick={() => storyline.setOrder([])}
        />
        <TrayButton icon={X} label={t('closeStoryline')} onClick={() => storyline.setPicking(false)} />
        <button
          type="button"
          disabled={steps.length === 0}
          onClick={() => storyline.setPreviewOpen(true)}
          className="ml-1 h-9 rounded-xl bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground outline-none transition-[opacity,scale] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.97] disabled:opacity-40"
        >
          {t('preview')}
        </button>
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {delivery ? t(DELIVERY_TEXT[delivery]) : announcement}
      </span>
    </section>
  )
}

function TrayButton({
  icon: Icon,
  label,
  hint,
  isPressed,
  isUnavailable = false,
  onClick,
}: {
  icon: LucideIcon
  label: string
  hint?: string
  isPressed?: boolean
  isUnavailable?: boolean
  onClick: () => void
}) {
  return (
    <Tooltip content={hint ? `${label} (${hint})` : label} side="top">
      <button
        type="button"
        aria-label={label}
        aria-pressed={isPressed}
        aria-disabled={isUnavailable || undefined}
        onClick={isUnavailable ? undefined : onClick}
        className={cn(
          'inline-flex size-8 shrink-0 items-center justify-center rounded-lg outline-none transition-[background-color,color,scale] duration-150 focus-visible:ring-2 focus-visible:ring-ring',
          isPressed ? 'bg-primary text-primary-foreground' : 'text-secondary-foreground hover:bg-muted',
          isUnavailable ? 'cursor-default opacity-35 hover:bg-transparent' : 'active:scale-[0.94]',
        )}
      >
        <Icon className="size-4" />
      </button>
    </Tooltip>
  )
}
