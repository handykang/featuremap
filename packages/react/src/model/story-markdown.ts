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

export function escapeMarkdown(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_[\]|~#]/g, '\\$&')
    .replace(/@/g, '@<!-- -->')
}

function escapeAttribute(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '&#124;')
    .replace(/`/g, '&#96;')
}

function titleCell({ number, title, status, next }: StoryPanel): string {
  const heading = `**${number}. ${escapeMarkdown(title)}**${status ? ` · ${STATUS_TEXT[status]}` : ''}`
  if (!next) return heading
  return `${heading}<br>${next.label ? `${escapeMarkdown(next.label)} →` : '→'}`
}

function frameMarkup(frame: StoryFrame, panel: StoryPanel, width: number, input: StoryMarkdownInput): string {
  if (!frame.image) return escapeMarkdown(frame.emptyText)
  const alt = [`${panel.number}. ${panel.title}`, frame.caption].filter(Boolean).join(' ')
  const image = `<img src="${escapeAttribute(input.imageUrl(frame.image))}" width="${width}" alt="${escapeAttribute(alt)}">`
  return frame.caption ? `${escapeMarkdown(frame.caption)}<br>${image}` : image
}

function imageCell(panel: StoryPanel, input: StoryMarkdownInput): string {
  return panel.frames.map((frame) => frameMarkup(frame, panel, input.imageWidth, input)).join('<br>')
}

export function formatStoryMarkdown(input: StoryMarkdownInput): string {
  const { panels, name, versionLabel, storyUrl } = input
  const columnCount = Math.min(input.panelsPerRow, panels.length)
  const rowOf = (cells: readonly string[]) =>
    `| ${Array.from({ length: columnCount }, (_, index) => cells[index] ?? '').join(' | ')} |`

  const rows: string[] = []
  for (let start = 0; start < panels.length; start += columnCount) {
    const group = panels.slice(start, start + columnCount)
    rows.push(rowOf(group.map(titleCell)))
    if (start === 0) rows.push(`|${' --- |'.repeat(columnCount)}`)
    rows.push(rowOf(group.map((panel) => imageCell(panel, input))))
  }

  const heading = `**${escapeMarkdown(name)}** ${escapeMarkdown(versionLabel)}`
  return `${storyUrl ? `${heading} · [Open storyline](${storyUrl.replaceAll('(', '%28').replaceAll(')', '%29')})` : heading}\n\n${rows.join('\n')}\n`
}
