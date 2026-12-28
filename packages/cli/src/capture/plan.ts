import type { Card, Column, FeatureMapDocument } from '@featuremap/schema'
import { UsageError } from '../io.js'
import { ownValue, resolveSettings, type CaptureConfig, type ResolvedSettings } from './config.js'

export interface CaptureSelection {
  cards: string[]
  flows: string[]
  columns: string[]
}

export interface CaptureTarget {
  cardId: string
  title: string
  column: string
  image: string | undefined
}

export interface CaptureShot extends CaptureTarget {
  kind: 'shot'
  url: string
  baseUrl: string
  settings: ResolvedSettings
  environment: string | undefined
  build: string | undefined
}

export interface CaptureOverrides {
  baseUrl?: string
  environment?: string
  build?: string
}

export interface CaptureSkip extends CaptureTarget {
  kind: 'skip'
  reason: string
}

const ABSOLUTE_URL = /^[a-z][a-z0-9+.-]*:/i
const HTTP_URL = /^https?:\/\//i
const DYNAMIC_ROUTE = /[:*[\]{}]/

export function assertKnown(
  option: string,
  requested: readonly string[],
  known: readonly string[],
  command = 'capture',
): void {
  const unknown = requested.filter((value) => !known.includes(value))
  if (unknown.length > 0) {
    throw new UsageError(`featuremap ${command}: unknown ${option} "${unknown.join('", "')}" (known: ${known.join(', ') || 'none'})`)
  }
}

function selectColumns(document: FeatureMapDocument, config: CaptureConfig, requested: readonly string[]): Column[] {
  const { columns } = document.meta
  if (requested.length > 0) return columns.filter(({ key }) => requested.includes(key))
  return columns.filter(({ key, kind }) => kind === 'web' || ownValue(config.columns, key) !== undefined)
}

function addressOnCard(card: Card, column: Column): string | undefined {
  return (
    card.views?.[column.key]?.path ??
    card.agent?.routes?.find((route) => route.startsWith('/') && !DYNAMIC_ROUTE.test(route))
  )
}

export function joinUrl(baseUrl: string, address: string): string {
  if (ABSOLUTE_URL.test(address)) return address
  return `${baseUrl.replace(/\/+$/, '')}/${address.replace(/^\/+/, '')}`
}

export function planCaptures(
  document: FeatureMapDocument,
  config: CaptureConfig,
  selection: CaptureSelection,
  overrides: CaptureOverrides,
  affectedCards?: ReadonlySet<string>,
): Array<CaptureShot | CaptureSkip> {
  const cardIds = document.flows.flatMap(({ cards }) => cards.map(({ id }) => id))
  const columnKeys = document.meta.columns.map(({ key }) => key)
  assertKnown('--card', selection.cards, cardIds)
  assertKnown('--flow', selection.flows, document.flows.map(({ id }) => id))
  assertKnown('--column', selection.columns, columnKeys)
  assertKnown('card in the capture config', Object.keys(config.cards ?? {}), cardIds)
  assertKnown('column in the capture config', Object.keys(config.columns ?? {}), columnKeys)

  const cards = document.flows
    .filter(({ id }) => selection.flows.length === 0 || selection.flows.includes(id))
    .flatMap((flow) => flow.cards)
    .filter(({ id }) => selection.cards.length === 0 || selection.cards.includes(id))
    .filter(({ id }) => affectedCards === undefined || affectedCards.has(id))

  return cards.flatMap((card) =>
    selectColumns(document, config, selection.columns).flatMap((column): Array<CaptureShot | CaptureSkip> => {
      const view = card.views?.[column.key]
      if (view === null) return []
      const target = { cardId: card.id, title: card.title, column: column.key, image: view?.image }
      const skip = (reason: string): CaptureSkip[] => [{ kind: 'skip', ...target, reason }]

      const cardSettings = ownValue(config.cards, card.id)
      if (cardSettings?.skip) return skip(cardSettings.skip)
      if (view === undefined && !cardSettings?.path) return skip(`no views.${column.key} on this card`)
      const trustedAddress = cardSettings?.path
      const address = trustedAddress ?? addressOnCard(card, column)
      if (!address) return skip(`no address: set views.${column.key}.path or a path in the capture config`)
      if (ABSOLUTE_URL.test(address) && !HTTP_URL.test(address)) return skip(`not a web address: ${address}`)

      const columnSettings = ownValue(config.columns, column.key)
      const baseUrl = overrides.baseUrl ?? columnSettings?.baseUrl ?? config.baseUrl
      if (!baseUrl) {
        throw new UsageError('featuremap capture: pass --base-url <url> or set baseUrl in the capture config')
      }
      const url = joinUrl(baseUrl, address)
      if (!URL.canParse(url)) return skip(`not a web address: ${address}`)
      if (!trustedAddress && new URL(url).origin !== new URL(baseUrl).origin) {
        return skip(`on another site: put this path in the capture config to allow it: ${address}`)
      }
      const settings = resolveSettings(config, document.meta, column, cardSettings)
      const environment = overrides.environment ?? columnSettings?.environment ?? config.environment
      const build = overrides.build ?? config.build
      return [{ kind: 'shot', ...target, url, baseUrl, settings, environment, build }]
    }),
  )
}
