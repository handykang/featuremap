import { readFile } from 'node:fs/promises'

const listCards = ({ flows }) => flows.flatMap(({ cards }) => cards)

export async function readEarlierMap(file) {
  const text = await readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  return text === null ? null : JSON.parse(text)
}

export function leaveOutNewScreens(map, earlierMap) {
  if (!earlierMap) return { map, newScreens: [] }
  const earlierViews = new Map(listCards(earlierMap).map(({ id, views }) => [id, views ?? {}]))
  const isNew = (cardId, column) => !earlierViews.get(cardId)?.[column]
  const newScreens = []
  const withoutNew = (card) => {
    const views = Object.entries(card.views ?? {}).map(([column, view]) => {
      if (!view || !isNew(card.id, column)) return [column, view]
      newScreens.push(`${card.id} · ${column}`)
      return [column, null]
    })
    return { ...card, views: Object.fromEntries(views) }
  }
  const flows = map.flows.map((flow) => ({ ...flow, cards: flow.cards.map(withoutNew) }))
  return { map: { ...map, flows }, newScreens }
}
