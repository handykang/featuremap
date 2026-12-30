import type { ReactNode } from 'react'
import type { Flow, Meta } from '@featuremap/schema/browser'
import type { ReaderPlace } from '../model/reader'
import { stopOf, type StoryFlow } from '../model/story-flow'
import { CardThumbnail } from './CardThumbnail'
import { StepNumber } from './StepNumber'
import { MapText } from '../lib/map-text'

export function ReaderList({
  meta,
  flows,
  storyFlow,
  flowMenu,
  resolveImageUrl,
  onSelect,
}: {
  meta: Meta
  flows: readonly Flow[]
  storyFlow: StoryFlow | null
  flowMenu: ReactNode
  resolveImageUrl?: (path: string) => string
  onSelect: (place: ReaderPlace) => void
}): ReactNode {
  return (
    <main className="flex-1 overflow-y-auto px-6 pt-8 pb-24 max-sm:px-4 max-sm:pt-5">
      {flowMenu && <div className="sticky top-3 z-10 mb-6 flex justify-center max-sm:mb-5">{flowMenu}</div>}
      <div className="mx-auto flex max-w-[1120px] flex-col gap-10">
        {flows.map((flow) => (
          <section key={flow.id}>
            <h2 className="text-[19px] font-bold tracking-tight keep-words"><MapText>{flow.title}</MapText></h2>
            {flow.subtitle && <p className="mt-1 text-[14px] text-muted-foreground keep-words"><MapText>{flow.subtitle}</MapText></p>}
            <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-4">
              {flow.cards.map((card) => (
                <li key={card.id} className="flex">
                  <button
                    type="button"
                    onClick={() => onSelect({ flow, card })}
                    className="flex w-full cursor-pointer flex-col rounded-2xl border border-border bg-card p-3 text-left shadow-xs outline-none transition-[border-color,box-shadow] duration-150 hover:border-border-strong hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CardThumbnail meta={meta} card={card} resolveImageUrl={resolveImageUrl} className="aspect-[16/10] h-auto" />
                    <span className="mt-3 flex items-center gap-2 text-[15px] font-semibold tracking-tight keep-words">
                      <StepNumber step={stopOf(storyFlow, card.id)?.step} />
                      <MapText>{card.title}</MapText>
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground keep-words">
                      <MapText>{card.conditions?.what ?? card.subtitle}</MapText>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  )
}
