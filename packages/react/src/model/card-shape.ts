import type { Card, Meta } from '@featuremap/schema/browser'
import type { FlowDirection } from './canvas-layout'
import { isPhoneColumn, mainColumn, pickCover, type CoverChoice } from './cover'

export interface CardShape {
  width: number
  height: number
  checksRow?: number
}

export const WIDE_CARD: CardShape = { width: 320, height: 252 }
const PHONE_CARD: CardShape = { width: 280, height: 252 }
const CHECKS_ROW_HEIGHT = 28
const CARD_FRAME = 18
const TITLE_ROW_HEIGHT = 40
const NARROWEST_CARD = 240
export const PHONE_SCREEN = { width: 195, height: 422 } as const

export function hasPhoneCover(card: Card, meta: Meta, choice: CoverChoice): boolean {
  const { status, column } = pickCover(card, meta, choice)
  return status === 'image' && column !== undefined && isPhoneColumn(column, meta)
}

export function chooseCardShape(cards: readonly Card[], meta: Meta, choice: CoverChoice, hasChecks: boolean): CardShape {
  const phoneCards = cards.filter((card) => hasPhoneCover(card, meta, choice))
  const { width, height } = phoneCards.length > cards.length / 2 ? PHONE_CARD : WIDE_CARD
  return hasChecks ? { width, height: height + CHECKS_ROW_HEIGHT, checksRow: CHECKS_ROW_HEIGHT } : { width, height }
}

export function resizeImages(shape: CardShape, cards: readonly Card[], meta: Meta, choice: CoverChoice, scale: number): CardShape {
  if (scale === 1) return shape
  const phoneHeight = shape.height - (shape.checksRow ?? 0) - CARD_FRAME
  const phoneScreen = { width: (phoneHeight * PHONE_SCREEN.width) / PHONE_SCREEN.height, height: phoneHeight }
  const wideScreen = { width: shape.width - CARD_FRAME, height: phoneHeight - TITLE_ROW_HEIGHT }
  const kinds = new Set(cards.filter((card) => pickCover(card, meta, choice).status === 'image').map((card) => hasPhoneCover(card, meta, choice)))
  const screens = [...(kinds.has(true) ? [phoneScreen] : []), ...(kinds.has(false) || kinds.size === 0 ? [wideScreen] : [])]
  const change = (side: 'width' | 'height') => Math.round(Math.max(...screens.map((screen) => screen[side] * (scale - 1))))
  return { ...shape, width: Math.max(NARROWEST_CARD, shape.width + change('width')), height: shape.height + change('height') }
}

export function widthForNames(shape: CardShape, resized: CardShape, direction: FlowDirection): number {
  const areNamesBesideLines = direction === 'downward'
  return areNamesBesideLines && resized.width < shape.width ? NARROWEST_CARD : shape.width
}

export function routeOf(card: Card, meta: Meta, choice: CoverChoice): string | undefined {
  const { view } = pickCover(card, meta, choice)
  return card.agent?.routes?.[0] ?? view?.path ?? card.views?.[mainColumn(meta)?.key ?? '']?.path
}
