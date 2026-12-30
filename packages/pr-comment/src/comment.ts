import { escapeMarkdown, formatMarkdownImage, formatTableDivider, formatTableRow, type Meta } from '@featuremap/schema'
import type { MapChanges, ScreenChange, ScreenImage, TextChange, TextPart } from './screen-changes.js'

type Lang = Meta['lang']

export interface CommentInput {
  mapPath: string
  meta: Meta
  changes: MapChanges
  baseSha: string
  headSha: string
  repositoryUrl: string
}

const MAX_BODY_LENGTH = 60_000
const MAX_TITLE_LENGTH = 100
const IMAGE_WIDTH_BY_FRAME = { desktop: 400, tablet: 300, mobile: 220, phone: 220 } as const

const TEXT = {
  ko: {
    heading: (count: number) => `바뀐 화면 ${count}개`,
    onlyTexts: '화면은 그대로, 설명만 바뀜',
    unchanged: '바뀐 화면 없음',
    columns: ['화면', '전', '후'],
    type: { added: '추가', changed: '변경', removed: '삭제' },
    empty: { external: '바깥 주소의 그림이라 표시하지 않음', missing: '그림 파일 없음', none: '그림 없음' },
    absent: { before: '없던 화면', after: '지운 화면' },
    textsHeading: '설명만 바뀐 카드',
    parts: { description: '제목·설명', conditions: '조건', lifecycle: '상태', views: '화면 정보', agent: '코드 연결' },
    omitted: (count: number) => `너무 길어서 ${count}개는 줄였습니다.`,
    compared: (base: string, head: string) => `${base} 와 ${head} 비교`,
  },
  en: {
    heading: (count: number) => `${count} changed screen${count === 1 ? '' : 's'}`,
    onlyTexts: 'Same screens, only descriptions changed',
    unchanged: 'No screen changes',
    columns: ['Screen', 'Before', 'After'],
    type: { added: 'Added', changed: 'Changed', removed: 'Removed' },
    empty: { external: 'Image on another site, not shown', missing: 'Image file not found', none: 'No image' },
    absent: { before: 'New screen', after: 'Removed' },
    textsHeading: 'Cards with only description changes',
    parts: { description: 'title and text', conditions: 'conditions', lifecycle: 'status', views: 'screen details', agent: 'code links' },
    omitted: (count: number) => `${count} more left out because the comment is too long.`,
    compared: (base: string, head: string) => `Compared ${base} with ${head}`,
  },
  ja: {
    heading: (count: number) => `変更された画面 ${count}件`,
    onlyTexts: '画面はそのまま、説明のみ変更',
    unchanged: '変更された画面はありません',
    columns: ['画面', '変更前', '変更後'],
    type: { added: '追加', changed: '変更', removed: '削除' },
    empty: { external: '外部サイトの画像のため表示しません', missing: '画像ファイルが見つかりません', none: '画像なし' },
    absent: { before: '新しい画面', after: '削除された画面' },
    textsHeading: '説明のみ変更されたカード',
    parts: { description: 'タイトル・説明', conditions: '条件', lifecycle: '状態', views: '画面情報', agent: 'コードとの関連' },
    omitted: (count: number) => `長すぎるため、${count}件を省略しました。`,
    compared: (base: string, head: string) => `${base} と ${head} を比較`,
  },
} as const satisfies Record<Lang, unknown>

export function commentMarker(mapPath: string): string {
  return `<!-- featuremap-pr-comment ${Buffer.from(mapPath).toString('base64url')} -->`
}

function shortText(text: string): string {
  const characters = [...text]
  return escapeMarkdown(characters.length > MAX_TITLE_LENGTH ? `${characters.slice(0, MAX_TITLE_LENGTH).join('')}…` : text)
}

function imageUrl(repositoryUrl: string, { sha, path }: Extract<ScreenImage, { kind: 'image' }>): string {
  return `${repositoryUrl}/blob/${sha}/${path.split('/').map(encodeURIComponent).join('/')}?raw=true`
}

function imageCell(change: ScreenChange, side: 'before' | 'after', { meta, repositoryUrl }: CommentInput): string {
  const text = TEXT[meta.lang]
  const image = change[side]
  const isAbsent = (change.type === 'added' && side === 'before') || (change.type === 'removed' && side === 'after')
  if (isAbsent) return text.absent[side]
  if (image.kind !== 'image') return text.empty[image.kind]
  const label = side === 'before' ? text.columns[1] : text.columns[2]
  return formatMarkdownImage({
    src: imageUrl(repositoryUrl, image),
    width: IMAGE_WIDTH_BY_FRAME[change.column?.frame ?? meta.frame],
    alt: `${[...change.title].slice(0, MAX_TITLE_LENGTH).join('')} ${label}`,
  })
}

function screenRow(change: ScreenChange, input: CommentInput): string {
  const { meta } = input
  const column = meta.columns.length > 1 && change.column ? `<br>${shortText(change.column.label)}` : ''
  const name = `**${shortText(change.title)}**<br>${TEXT[meta.lang].type[change.type]}${column}`
  return formatTableRow([name, imageCell(change, 'before', input), imageCell(change, 'after', input)])
}

function textLine({ title, parts }: TextChange, lang: Lang): string {
  const names: Record<TextPart, string> = TEXT[lang].parts
  return `- ${shortText(title)}: ${parts.map((part) => names[part]).join(', ')}`
}

function takeWhileFits(lines: string[], budget: number): string[] {
  let used = 0
  const firstTooLong = lines.findIndex((line) => (used += line.length + 1) > budget)
  return firstTooLong === -1 ? lines : lines.slice(0, firstTooLong)
}

export function formatComment(input: CommentInput): string {
  const { changes, meta, mapPath, baseSha, headSha } = input
  const text = TEXT[meta.lang]
  const { screens, texts } = changes
  const compared = `<sub>${shortText(meta.name)} · ${text.compared(`\`${baseSha.slice(0, 7)}\``, `\`${headSha.slice(0, 7)}\``)}</sub>`
  if (screens.length === 0 && texts.length === 0) {
    return [commentMarker(mapPath), `### ${text.unchanged}`, '', compared].join('\n')
  }

  const rows = takeWhileFits(screens.map((change) => screenRow(change, input)), MAX_BODY_LENGTH)
  const usedByRows = rows.join('\n').length
  const lines = takeWhileFits(texts.map((change) => textLine(change, meta.lang)), MAX_BODY_LENGTH - usedByRows)
  const omitted = screens.length - rows.length + (texts.length - lines.length)
  return [
    commentMarker(mapPath),
    `### ${screens.length > 0 ? text.heading(screens.length) : text.onlyTexts}`,
    '',
    ...(rows.length > 0 ? [formatTableRow(text.columns), formatTableDivider(text.columns.length), ...rows, ''] : []),
    ...(lines.length > 0 ? [...(rows.length > 0 ? [`**${text.textsHeading}**`, ''] : []), ...lines, ''] : []),
    ...(omitted > 0 ? [text.omitted(omitted), ''] : []),
    compared,
  ].join('\n')
}
