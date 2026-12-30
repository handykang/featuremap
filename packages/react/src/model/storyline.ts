import { listCardLinks, type Card, type CardChange, type Column, type Edge, type Flow, type Meta } from '@featuremap/schema/browser'
import { listImageColumns, pickCover, type Cover } from './cover'
import { cardKey, type VersionViewModel } from './versions'
import { VIEWER_TEXT, type ViewerText } from './viewer-text'

export interface StoryStep {
  id: string
  flowId: string
  key: string
  card: Card
  baseCard: Card | undefined
  changeType: CardChange['type'] | undefined
}

export interface StoryLink {
  label: string | undefined
  isConnected: boolean
}

export function togglePick(story: readonly string[], cardId: string): string[] {
  return story.includes(cardId) ? story.filter((id) => id !== cardId) : [...story, cardId]
}

export function findPath(edges: readonly Edge[], from: string, to: string): string[] | null {
  const cameFrom = new Map<string, string | null>([[from, null]])
  const queue = [from]
  for (const current of queue) {
    if (current === to) {
      const path: string[] = []
      for (let step: string | null = to; step !== null; step = cameFrom.get(step) ?? null) path.unshift(step)
      return path
    }
    for (const edge of edges) {
      if (edge.from !== current || cameFrom.has(edge.to)) continue
      cameFrom.set(edge.to, current)
      queue.push(edge.to)
    }
  }
  return null
}

export function extendStory(story: readonly string[], cardId: string, edges: readonly Edge[]): string[] {
  const last = story.at(-1)
  const path = last === undefined ? null : findPath(edges, last, cardId)
  const additions = path ?? [cardId]
  return [...story, ...additions.filter((id) => !story.includes(id))]
}

function storyFlows(viewModel: VersionViewModel): Flow[] {
  return [...viewModel.targetFlows, ...viewModel.baseFlows]
}

function linksBetweenCards(flows: readonly Flow[]): Edge[] {
  return listCardLinks(flows).map(({ from, to, edge }) => ({ ...edge, from, to }))
}

export function storyEdges({ targetFlows, baseFlows }: VersionViewModel): Edge[] {
  const targetIds = new Set(targetFlows.flatMap(({ cards }) => cards.map(({ id }) => id)))
  const targetEdges = linksBetweenCards(targetFlows)
  const edgesOfRemovedCards = linksBetweenCards(baseFlows).filter(
    ({ from, to }) => !targetIds.has(from) || !targetIds.has(to),
  )
  return [...targetEdges, ...edgesOfRemovedCards]
}

export function resolveStory(story: readonly string[], viewModel: VersionViewModel): StoryStep[] {
  const flows = storyFlows(viewModel)
  return story.flatMap((id): StoryStep[] => {
    const flow = flows.find((candidate) => candidate.cards.some((card) => card.id === id))
    const card = flow?.cards.find((candidate) => candidate.id === id)
    if (!flow || !card) return []
    const key = cardKey(flow.id, id)
    return [
      {
        id,
        flowId: flow.id,
        key,
        card,
        baseCard: viewModel.baseCardsByKey.get(key),
        changeType: viewModel.cardChangesByKey.get(key)?.type,
      },
    ]
  })
}

export function linkBetween<Link extends Edge>(from: string, to: string, edges: readonly Link[]): Link | undefined {
  return edges.find((candidate) => candidate.from === from && candidate.to === to)
}

function describeLink(edge: Edge | undefined): StoryLink {
  return { label: edge?.label, isConnected: edge !== undefined }
}

export interface StoryFrame {
  image: string | undefined
  caption: string | undefined
  emptyText: string
}

export interface StoryPanel {
  number: number
  title: string
  code: string | undefined
  status: CardChange['type'] | undefined
  frames: StoryFrame[]
  next: StoryLink | null
}

export interface StoryPanelOptions {
  meta: Meta
  columnKey: string | null
  isShowingChanges: boolean
  isShowingBefore: boolean
  targetVersion: string
  baseVersion: string | null
}

export function listStoryColumns(steps: readonly StoryStep[], meta: Meta): Column[] {
  return listImageColumns(
    steps.flatMap(({ card, baseCard }) => (baseCard ? [card, baseCard] : [card])),
    meta,
  )
}

function frameOf(cover: Cover, text: ViewerText): StoryFrame {
  if (cover.status === 'image') return { image: cover.image, caption: undefined, emptyText: '' }
  const { column, view, status } = cover
  return {
    image: undefined,
    caption: undefined,
    emptyText: view === null && column ? text('notOn', { surface: column.label }) : (view?.path ?? text(status)),
  }
}

function framesOf({ card, baseCard, changeType }: StoryStep, options: StoryPanelOptions, text: ViewerText): StoryFrame[] {
  const cover = pickCover(card, options.meta, { columnKey: options.columnKey })
  const after = frameOf(cover, text)
  if (!options.isShowingBefore || changeType !== 'changed' || !baseCard) return [after]
  const before = frameOf(pickCover(baseCard, options.meta, { columnKey: cover.column?.key }), text)
  if (!before.image || !after.image || before.image === after.image) return [after]
  return [
    { ...before, caption: `v${options.baseVersion}` },
    { ...after, caption: `v${options.targetVersion}` },
  ]
}

export function buildStoryPanels(
  steps: readonly StoryStep[],
  edges: readonly Edge[],
  options: StoryPanelOptions,
  text: ViewerText = VIEWER_TEXT.en,
): StoryPanel[] {
  return steps.map((step, index) => {
    const next = steps[index + 1]
    return {
      number: index + 1,
      title: step.card.title,
      code: step.card.code,
      status: options.isShowingChanges ? step.changeType : undefined,
      frames: framesOf(step, options, text),
      next: next ? describeLink(linkBetween(step.id, next.id, edges)) : null,
    }
  })
}

export function formatStoryJson(steps: readonly StoryStep[], titleOf: (step: StoryStep) => string = ({ card }) => card.title): string {
  const ends = [steps[0], steps.at(-1)].flatMap((step) => step ?? [])
  const [first, last] = ends
  const isOneCard = first?.id === last?.id
  const story = {
    id: isOneCard ? first?.id : ends.map(({ id }) => id).join('-to-'),
    title: (isOneCard ? ends.slice(0, 1) : ends).map(titleOf).join(' → '),
    steps: steps.map(({ id }) => ({ card: id })),
  }
  return `${JSON.stringify(story, null, 2)}\n`
}

export function storyVersionLabel(targetVersion: string, baseVersion: string | null): string {
  return baseVersion ? `v${baseVersion} → v${targetVersion}` : `v${targetVersion}`
}
