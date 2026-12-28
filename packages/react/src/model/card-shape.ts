import type { Card, Meta } from '@featuremap/schema/browser'
import { isPhoneColumn, mainColumn, pickCover, type CoverChoice } from './cover'

export interface CardShape {
  width: number
  height: number
}

export const WIDE_CARD: CardShape = { width: 320, height: 252 }
const PHONE_CARD: CardShape = { width: 280, height: 252 }
const CHECKS_ROW_HEIGHT = 28

export function hasPhoneCover(card: Card, meta: Meta, choice: CoverChoice): boolean {
  const { status, column } = pickCover(card, meta, choice)
  return status === 'image' && column !== undefined && isPhoneColumn(column, meta)
}

export function chooseCardShape(cards: readonly Card[], meta: Meta, choice: CoverChoice, hasChecks: boolean): CardShape {
  const phoneCards = cards.filter((card) => hasPhoneCover(card, meta, choice))
  const { width, height } = phoneCards.length > cards.length / 2 ? PHONE_CARD : WIDE_CARD
  return { width, height: hasChecks ? height + CHECKS_ROW_HEIGHT : height }
}

export function routeOf(card: Card, meta: Meta, choice: CoverChoice): string | undefined {
  const { view } = pickCover(card, meta, choice)
  return card.agent?.routes?.[0] ?? view?.path ?? card.views?.[mainColumn(meta)?.key ?? '']?.path
}
