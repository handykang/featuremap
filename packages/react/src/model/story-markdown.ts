import { escapeMarkdown, formatMarkdownImage, formatTableDivider, formatTableRow } from '@featuremap/schema/browser'
import type { StoryFrame, StoryPanel } from './storyline'

export interface StoryMarkdownInput {
  name: string
  versionLabel: string
  panels: readonly StoryPanel[]
  panelsPerRow: number
  imageWidth: number
  imageUrl: (path: string) => string
  storyUrl: string | null
}

const STATUS_TEXT = { added: 'Added', changed: 'Changed', removed: 'Removed' } as const

function titleCell({ number, title, status, next }: StoryPanel): string {
  const heading = `**${number}. ${escapeMarkdown(title)}**${status ? ` · ${STATUS_TEXT[status]}` : ''}`
  if (!next) return heading
  return `${heading}<br>${next.label ? `${escapeMarkdown(next.label)} →` : '→'}`
}

function frameMarkup(frame: StoryFrame, panel: StoryPanel, width: number, input: StoryMarkdownInput): string {
  if (!frame.image) return escapeMarkdown(frame.emptyText)
  const alt = [`${panel.number}. ${panel.title}`, frame.caption].filter(Boolean).join(' ')
  const image = formatMarkdownImage({ src: input.imageUrl(frame.image), width, alt })
  return frame.caption ? `${escapeMarkdown(frame.caption)}<br>${image}` : image
}

function imageCell(panel: StoryPanel, input: StoryMarkdownInput): string {
  return panel.frames.map((frame) => frameMarkup(frame, panel, input.imageWidth, input)).join('<br>')
}

export function formatStoryMarkdown(input: StoryMarkdownInput): string {
  const { panels, name, versionLabel, storyUrl } = input
  const columnCount = Math.min(input.panelsPerRow, panels.length)
  const rowOf = (cells: readonly string[]) =>
    formatTableRow(Array.from({ length: columnCount }, (_, index) => cells[index] ?? ''))

  const rows: string[] = []
  for (let start = 0; start < panels.length; start += columnCount) {
    const group = panels.slice(start, start + columnCount)
    rows.push(rowOf(group.map(titleCell)))
    if (start === 0) rows.push(formatTableDivider(columnCount))
    rows.push(rowOf(group.map((panel) => imageCell(panel, input))))
  }

  const heading = `**${escapeMarkdown(name)}** ${escapeMarkdown(versionLabel)}`
  return `${storyUrl ? `${heading} · [Open storyline](${storyUrl.replaceAll('(', '%28').replaceAll(')', '%29')})` : heading}\n\n${rows.join('\n')}\n`
}
