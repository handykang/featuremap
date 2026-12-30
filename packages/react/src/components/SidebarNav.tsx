import { useState, type ReactNode } from 'react'
import type { Flow, FlowChange, Meta } from '@featuremap/schema/browser'
import { Layers, Sparkles } from 'lucide-react'
import { groupFlows } from '../model/filter'
import type { VersionOption } from '../model/versions'
import { isStoryFlowId } from '../model/story-flow'
import { MapText } from '../lib/map-text'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { audienceDotClass, flowDotClass } from './badges'
import { SidebarChecks, type SidebarChecksProps } from './SidebarChecks'
import { SidebarStories } from './SidebarStories'

type SidebarTab = 'screens' | 'stories'

export interface SidebarNavProps {
  meta: Meta
  flows: Flow[]
  storyFlows: readonly Flow[]
  selectedFlowId: string
  selectedAudience: string | null
  onlyChanged: boolean
  isDiffEnabled: boolean
  flowChangesById: ReadonlyMap<string, FlowChange>
  versions: VersionOption[]
  targetVersion: string
  baseVersion: string | null
  checks: SidebarChecksProps | null
  onSelectFlow: (flowId: string) => void
  onSelectAudience: (audienceKey: string | null) => void
  onToggleOnlyChanged: () => void
  onSelectVersion: (version: string) => void
  className?: string
}

export function SidebarNav({
  meta,
  flows,
  storyFlows,
  selectedFlowId,
  selectedAudience,
  onlyChanged,
  isDiffEnabled,
  flowChangesById,
  versions,
  targetVersion,
  baseVersion,
  checks,
  onSelectFlow,
  onSelectAudience,
  onToggleOnlyChanged,
  onSelectVersion,
  className,
}: SidebarNavProps): ReactNode {
  const t = useViewerText()
  const groups = groupFlows(flows, t)
  const audienceEntries = Object.entries(meta.audiences)
  const totalCards = flows.reduce((sum, flow) => sum + flow.cards.length, 0)
  const [opened, setOpened] = useState<{ tab: SidebarTab; whileShowing: string } | null>(null)
  const tabOfSelection: SidebarTab = isStoryFlowId(selectedFlowId) ? 'stories' : 'screens'
  const openTab = opened?.whileShowing === selectedFlowId ? opened.tab : tabOfSelection
  const hasStories = storyFlows.length > 0
  const isShowingStories = hasStories && openTab === 'stories'

  return (
    <aside
      className={cn(
        'flex w-[240px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-border bg-card px-3 py-4',
        className,
      )}
    >
      <div>
        {hasStories ? (
          <Tabs
            value={openTab}
            onValueChange={(tab: SidebarTab) => setOpened({ tab, whileShowing: selectedFlowId })}
            variant="segment"
            className="mb-3"
          >
            <TabsList className="h-8 w-full rounded-lg bg-muted/70 p-0.5 [&>div]:flex-1">
              <TabsTrigger value="screens" className="h-7 w-full rounded-md px-2 text-xs font-medium">
                {t('screens')}
              </TabsTrigger>
              <TabsTrigger value="stories" className="h-7 w-full rounded-md px-2 text-xs font-medium">
                {t('storyline')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        ) : (
          <div className="mb-2 px-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            {t('flows')}
          </div>
        )}
        {isShowingStories ? (
          <SidebarStories
            storyFlows={storyFlows}
            selectedFlowId={selectedFlowId}
            flowChangesById={flowChangesById}
            onSelectFlow={onSelectFlow}
          />
        ) : (
          <>
            <button
              type="button"
              onClick={() => onSelectFlow('all')}
              className={cn(
                'mb-2 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[12.5px] font-medium transition-colors active:scale-[0.98]',
                selectedFlowId === 'all'
                  ? 'bg-accent text-accent-foreground font-semibold'
                  : 'text-secondary-foreground hover:bg-muted',
              )}
            >
              <span className="inline-flex items-center gap-2">
                <Layers className="size-3.5" />
                {t('allFlows')}
              </span>
              <span className="font-mono text-[11px] tabular-nums opacity-70">{totalCards}</span>
            </button>

            <div className="space-y-3">
              {groups.map((section) => (
                <div key={section.group}>
                  <div className="px-2 pb-1 text-[11px] font-semibold text-muted-foreground">
                    <MapText>{section.group}</MapText>
                  </div>
                  <div className="space-y-0.5">
                    {section.flows.map((flow) => {
                      const change = isDiffEnabled ? flowChangesById.get(flow.id) : undefined
                      const isActive = selectedFlowId === flow.id
                      return (
                        <button
                          key={flow.id}
                          type="button"
                          onClick={() => onSelectFlow(flow.id)}
                          className={cn(
                            'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors active:scale-[0.98]',
                            isActive
                              ? 'bg-muted font-semibold text-foreground'
                              : 'font-medium text-secondary-foreground hover:bg-muted/70 hover:text-foreground',
                          )}
                        >
                          <span className="inline-flex min-w-0 items-center gap-2">
                            <span className={cn('size-1.5 shrink-0 rounded-full', flowDotClass(change))} />
                            <span className="truncate"><MapText>{flow.title}</MapText></span>
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                            {flow.cards.length}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {audienceEntries.length > 0 && (
        <div>
          <div className="mb-2 px-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            {t('audience')}
          </div>
          <div className="flex flex-wrap gap-1.5 px-1">
            <button
              type="button"
              onClick={() => onSelectAudience(null)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-medium transition-colors active:scale-[0.96]',
                selectedAudience === null
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-card text-secondary-foreground hover:bg-muted',
              )}
            >
              {t('all')}
            </button>
            {audienceEntries.map(([key, audience]) => {
              const isSelected = selectedAudience === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectAudience(isSelected ? null : key)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-medium transition-colors active:scale-[0.96]',
                    isSelected
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-card text-secondary-foreground hover:bg-muted',
                  )}
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      isSelected ? 'bg-background' : audienceDotClass(meta, key),
                    )}
                  />
                  <MapText>{audience.label}</MapText>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {checks && <SidebarChecks {...checks} />}

      {isDiffEnabled && (
        <div className="px-1">
          <button
            type="button"
            onClick={onToggleOnlyChanged}
            className={cn(
              'flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors active:scale-[0.97]',
              onlyChanged
                ? 'border-indigo-300 bg-accent text-accent-foreground dark:border-indigo-400/40'
                : 'border-border bg-muted/50 text-secondary-foreground hover:bg-muted',
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5" />
              {t('changedOnly')}
            </span>
            <span className="font-mono text-[10px]">{onlyChanged ? t('on') : t('off')}</span>
          </button>
        </div>
      )}

      <div className="mt-auto border-t border-border pt-4">
        <div className="mb-2.5 px-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          {t('versionTimeline')}
        </div>
        <div className="space-y-0 px-1">
          {versions.map((entry, index) => {
            const isTarget = entry.version === targetVersion
            const isBase = isDiffEnabled && entry.version === baseVersion
            const isLast = index === versions.length - 1
            return (
              <button
                key={entry.version}
                type="button"
                disabled={!entry.hasSnapshot}
                onClick={() => onSelectVersion(entry.version)}
                className={cn(
                  'relative flex w-full flex-col gap-0.5 rounded-md py-1.5 pr-2 pl-5 text-left transition-colors',
                  entry.hasSnapshot ? 'cursor-pointer hover:bg-muted/70' : 'cursor-default opacity-60',
                )}
              >
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className="absolute top-4 bottom-[-8px] left-[7px] w-px bg-border"
                  />
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute top-2.5 left-1 size-2 rounded-full border-2 border-card ring-1',
                    isTarget
                      ? 'bg-primary ring-primary/40'
                      : isBase
                        ? 'bg-emerald-500 ring-emerald-500/40'
                        : 'bg-border-strong ring-border-strong',
                  )}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11.5px] font-semibold text-foreground">
                    v{entry.version}
                  </span>
                  <span
                    className={cn(
                      'font-mono text-[10px] tabular-nums',
                      isTarget
                        ? 'font-semibold text-primary'
                        : isBase
                          ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                          : 'text-muted-foreground',
                    )}
                  >
                    {entry.isCurrent ? t('latest') : isBase ? t('baseTag') : (entry.releasedAt ?? t('draftTag'))}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </aside>
  )
}
