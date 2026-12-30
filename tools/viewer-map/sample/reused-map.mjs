import { cp, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const here = import.meta.dirname
const SHOTS = ['list', 'pay', 'detail']
const SIGN_UP_TITLES = ['약관 동의', '휴대폰 인증', '계정 정보', '관심 상품', '알림 설정', '프로필 사진', '초대 코드', '가입 완료']

function cardOf(id, title, index, position) {
  return {
    id,
    title,
    position,
    conditions: { who: ['guest'], what: `${title} 화면에서 할 일을 마칩니다.` },
    views: { web: { path: `/${id}`, image: `shots/${SHOTS[index % SHOTS.length]}-web.svg` } },
  }
}

function signUpFlow(cardCount) {
  const titles = [...SIGN_UP_TITLES.slice(0, cardCount - 1), SIGN_UP_TITLES.at(-1)]
  const cards = titles.map((title, index) => cardOf(`sign-up-${index + 1}`, title, index, { col: index, row: 0 }))
  return {
    id: 'sign-up',
    title: '회원가입',
    subtitle: '처음 온 손님이 회원이 되는 과정',
    group: '계정',
    cards,
    edges: cards.slice(1).map(({ id }, index) => ({ from: cards[index].id, to: id, label: '다음' })),
  }
}

function orderFlow() {
  return {
    id: 'order',
    title: '주문하기',
    subtitle: '장바구니부터 주문 완료까지',
    group: '쇼핑',
    cards: [
      cardOf('cart', '장바구니', 0, { col: 0, row: 0 }),
      cardOf('payment', '결제', 1, { col: 1, row: 0 }),
      cardOf('order-done', '주문 완료', 2, { col: 2, row: 0 }),
    ],
    uses: [{ id: 'join', flow: 'sign-up', subtitle: '비회원만 거쳐요. 가입하면 결제로 이어집니다', position: { col: 0, row: 1 } }],
    edges: [
      { from: 'cart', to: 'payment', label: '주문하기' },
      { from: 'payment', to: 'order-done', label: '결제 성공' },
      { from: 'cart', to: 'join', label: '회원이 아님' },
      { from: 'join', to: 'payment', label: '가입 완료' },
    ],
  }
}

function reviewFlow() {
  return {
    id: 'review',
    title: '후기 쓰기',
    group: '쇼핑',
    cards: [cardOf('review-list', '후기 목록', 0, { col: 0, row: 0 }), cardOf('review-form', '후기 작성', 2, { col: 2, row: 0 })],
    uses: [
      { id: 'join', flow: 'sign-up', position: { col: 1, row: 0 } },
      { id: 'buy-first', flow: 'order', subtitle: '산 적이 없을 때', position: { col: 1, row: 1 } },
    ],
    edges: [
      { from: 'review-list', to: 'join', label: '비회원' },
      { from: 'join', to: 'review-form', label: '가입 완료' },
      { from: 'review-list', to: 'buy-first', label: '구매 내역 없음' },
    ],
  }
}

export async function writeReusedMap(folder, { signUpCards = 3 } = {}) {
  await mkdir(folder, { recursive: true })
  await cp(path.join(here, 'shots'), path.join(folder, 'shots'), { recursive: true })
  const map = {
    schemaVersion: '1.0',
    meta: {
      name: '모리 상점',
      lang: 'ko',
      frame: 'desktop',
      currentVersion: '1.0.0',
      columns: [{ key: 'web', label: '웹', short: 'WB', kind: 'web' }],
      audiences: { guest: { label: '손님', tone: 'neutral' } },
      staleAfterDays: 30,
    },
    versions: [{ version: '1.0.0', title: '첫 버전' }],
    flows: [orderFlow(), signUpFlow(signUpCards), reviewFlow()],
  }
  const file = path.join(folder, 'featuremap.json')
  await writeFile(file, `${JSON.stringify(map, null, 2)}\n`)
  return file
}
