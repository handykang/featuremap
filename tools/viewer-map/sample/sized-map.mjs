import { cp, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const here = import.meta.dirname
const COLUMNS_IN_FLOW = 5

const WORDS = {
  ko: {
    screens: ['시작 안내', '책 찾기', '책 소개', '빌리기', '빌리기 끝', '내 책장', '돌려주기', '알림', '의견 쓰기', '설정'],
    actions: ['열기', '책 고르기', '빌리기', '확인', '다시 찾기', '책장 보기', '책을 돌려주고 의견 쓰기', '취소', '저장'],
    flows: ['책 빌리기', '책장 정리', '알림 받기', '의견 나누기', '설정 바꾸기'],
  },
  en: {
    screens: ['Welcome', 'Find a book', 'About the book', 'Borrow', 'Borrowed', 'My shelf', 'Return', 'Alerts', 'Review', 'Settings'],
    actions: ['Open', 'Pick a book', 'Borrow', 'Confirm', 'Search again', 'See shelf', 'Return the book and write a review', 'Cancel', 'Save'],
    flows: ['Borrowing', 'Shelf', 'Alerts', 'Reviews', 'Settings'],
  },
}
const SHOTS = ['list-web.svg', 'detail-web.svg', 'pay-web.svg']

const CARDS_IN_FLOWS = { 5: [5], 8: [8], 14: [14], 22: [12, 10], 47: [12, 10, 9, 8, 8], 60: [20, 12, 10, 9, 9] }

function linksOf(cardCount) {
  const links = []
  for (let card = 1; card < cardCount; card += 1) {
    const isFirstInRow = card % COLUMNS_IN_FLOW === 0
    links.push([isFirstInRow ? card - COLUMNS_IN_FLOW : card - 1, card, card % 9])
    const above = card - COLUMNS_IN_FLOW
    if (!isFirstInRow && card % 3 === 1 && above >= 0) links.push([above, card, (card + 4) % 9])
  }
  if (cardCount > 3) links.push([3, 1, 4])
  return links
}

function flowOf(lang, flow, cardCount) {
  const { screens, actions, flows } = WORDS[lang]
  const idOf = (card) => `f${flow}-c${card}`
  return {
    id: `f${flow}`,
    title: flows[flow],
    cards: Array.from({ length: cardCount }, (_, card) => ({
      id: idOf(card),
      code: `${'ABCDE'[flow]}${card + 1}`,
      title: `${screens[card % screens.length]}${card < screens.length ? '' : ' 2'}`,
      position: { col: card % COLUMNS_IN_FLOW, row: Math.floor(card / COLUMNS_IN_FLOW) },
      views: { web: { image: `shots/${SHOTS[card % SHOTS.length]}` } },
    })),
    edges: linksOf(cardCount).map(([from, to, name]) => ({ from: idOf(from), to: idOf(to), label: actions[name] })),
  }
}

export function makeSizedMap(size, lang) {
  return {
    schemaVersion: '1.0',
    meta: { name: 'Library', lang, frame: 'desktop', currentVersion: '1.0.0', columns: [{ key: 'web', label: 'Web', kind: 'web' }] },
    flows: CARDS_IN_FLOWS[size].map((cardCount, flow) => flowOf(lang, flow, cardCount)),
  }
}

export async function writeSizedMap(folder, size, lang) {
  await mkdir(folder, { recursive: true })
  await cp(path.join(here, 'shots'), path.join(folder, 'shots'), { recursive: true })
  const file = path.join(folder, 'featuremap.json')
  await writeFile(file, JSON.stringify(makeSizedMap(size, lang), null, 2))
  return file
}
