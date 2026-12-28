import type { Card, Column, Meta, View } from '@featuremap/schema/browser'

const PHONE_FRAMES: ReadonlySet<Meta['frame']> = new Set(['phone', 'mobile'])

export interface CoverChoice {
  columnKey?: string | null
  stepColumnKey?: string
  isPhone?: boolean
}

export interface CardImage {
  column: Column
  path: string
}

export type NoImageReason = 'notInColumn' | 'guide' | 'notApplicable' | 'notCaptured'

export type Cover =
  | { status: 'image'; column: Column; view: View; image: string }
  | { status: NoImageReason; column: Column | undefined; view: View | null | undefined }

function isPhoneColumn({ kind, frame }: Column, meta: Meta): boolean {
  if (frame === undefined && kind === 'app') return true
  return PHONE_FRAMES.has(frame ?? meta.frame)
}

export function listCardImages(card: Card, meta: Meta, isPhone = false): CardImage[] {
  const images = meta.columns.flatMap((column) => {
    const path = card.views?.[column.key]?.image
    return path ? [{ column, path }] : []
  })
  const rank = ({ column }: CardImage) => (isPhone && isPhoneColumn(column, meta) ? 0 : column.kind === 'web' ? 1 : 2)
  return images.sort((a, b) => rank(a) - rank(b))
}

export function mainColumn({ columns }: Meta): Column | undefined {
  return columns.find(({ kind }) => kind === 'web') ?? columns[0]
}

function reasonForNoImage(card: Card, meta: Meta): Exclude<NoImageReason, 'notInColumn'> {
  if (card.kind === 'guide') return 'guide'
  return meta.columns.every(({ key }) => card.views?.[key] === null) ? 'notApplicable' : 'notCaptured'
}

export function pickCover(card: Card, meta: Meta, { columnKey, stepColumnKey, isPhone }: CoverChoice = {}): Cover {
  const images = listCardImages(card, meta, isPhone)
  const imageIn = (key: string | null | undefined) => images.find(({ column }) => column.key === key)
  const chosenColumn = meta.columns.find(({ key }) => key === columnKey)
  const picked = chosenColumn ? imageIn(chosenColumn.key) : (imageIn(stepColumnKey) ?? imageIn(card.cover) ?? images[0])
  if (picked) return { status: 'image', column: picked.column, view: card.views?.[picked.column.key] ?? {}, image: picked.path }

  const column = chosenColumn ?? mainColumn(meta)
  return {
    status: images.length > 0 ? 'notInColumn' : reasonForNoImage(card, meta),
    column,
    view: column && card.views?.[column.key],
  }
}

export function listImageColumns(cards: readonly Card[], meta: Meta): Column[] {
  return meta.columns.filter(({ key }) => cards.some((card) => card.views?.[key]?.image))
}
