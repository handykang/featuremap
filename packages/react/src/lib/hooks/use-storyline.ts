import { useCallback, useMemo, useState } from 'react'
import {
  extendStory,
  resolveStory,
  storyFlows,
  togglePick,
  type StoryStep,
} from '../../model/storyline'
import type { VersionViewModel } from '../../model/versions'

export type PickMode = 'one' | 'path'

export interface Storyline {
  steps: StoryStep[]
  isPicking: boolean
  isPreviewOpen: boolean
  nextPick: PickMode
  announcement: string
  numberByKey: ReadonlyMap<string, number>
  pick: (cardId: string, mode?: PickMode) => void
  setOrder: (cardIds: readonly string[]) => void
  setNextPick: (mode: PickMode) => void
  setPicking: (isPicking: boolean) => void
  setPreviewOpen: (isOpen: boolean) => void
  restore: (cardIds: readonly string[], isPreviewOpen: boolean) => void
}

export type StoryPicking = Pick<Storyline, 'numberByKey' | 'pick'>

export interface StorylineDefaults {
  story: readonly string[]
  isPreviewOpen: boolean
}

export function useStoryline(viewModel: VersionViewModel, defaults: StorylineDefaults): Storyline {
  const [story, setStory] = useState<readonly string[]>(defaults.story)
  const [isPicking, setPicking] = useState(defaults.story.length > 0)
  const [isPreviewOpen, setPreviewOpen] = useState(defaults.isPreviewOpen)
  const [nextPick, setNextPick] = useState<PickMode>('one')
  const [announcement, setAnnouncement] = useState('')

  const steps = useMemo(() => resolveStory(story, viewModel), [story, viewModel])
  const edges = useMemo(() => storyFlows(viewModel).flatMap((flow) => flow.edges), [viewModel])
  const numberByKey = useMemo(() => new Map(steps.map(({ key }, index) => [key, index + 1])), [steps])

  const pick = useCallback(
    (cardId: string, mode: PickMode = nextPick) => {
      const shown = steps.map(({ id }) => id)
      const next = mode === 'path' ? extendStory(shown, cardId, edges) : togglePick(shown, cardId)
      const added = next.length - shown.length
      setStory(next)
      setNextPick('one')
      setAnnouncement(`${added < 0 ? 'Removed' : `Added ${added}`}, ${next.length} in storyline`)
    },
    [steps, edges, nextPick],
  )

  const restore = useCallback((cardIds: readonly string[], isOpen: boolean) => {
    setStory(cardIds)
    setPicking(cardIds.length > 0)
    setPreviewOpen(isOpen)
    setNextPick('one')
    setAnnouncement('')
  }, [])

  return {
    steps,
    isPicking,
    isPreviewOpen: isPreviewOpen && steps.length > 0,
    nextPick,
    announcement,
    numberByKey,
    pick,
    setOrder: setStory,
    setNextPick,
    setPicking,
    setPreviewOpen,
    restore,
  }
}
