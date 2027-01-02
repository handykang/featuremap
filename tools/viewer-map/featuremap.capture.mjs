const readerUrl = process.env.VIEWER_MAP_READER_URL
const manyUrl = process.env.VIEWER_MAP_MANY_URL
const languagesUrl = process.env.VIEWER_MAP_LANGUAGES_URL
const readerLanguagesUrl = process.env.VIEWER_MAP_READER_LANGUAGES_URL
const reusedUrl = process.env.VIEWER_MAP_REUSED_URL
const checksUrl = process.env.VIEWER_MAP_CHECKS_URL

async function showOnlyProblems({ page, column }) {
  if (column === 'phone') await page.getByRole('button', { name: '사이드바 열기' }).click()
  await page.getByRole('button', { name: '문제 있는 화면만' }).last().click()
}

async function pickPayment({ page }) {
  for (let step = 0; step < 5; step += 1) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('0')
}

async function openLanguages({ page }) {
  await page.getByRole('button', { name: /^(언어|Language|言語): / }).click()
  await page.getByRole('option', { name: '日本語' }).waitFor()
}

async function showPlace({ page }) {
  await page.locator('[data-reused-flow]').first().evaluate((place) => place.scrollIntoView({ block: 'center' }))
}

async function openPlaces({ page }) {
  await page.getByRole('button', { name: /^쓰이는 곳/ }).click()
  await page.getByRole('menuitem').first().waitFor()
}

async function showHandle({ page }) {
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: '장바구니 옮기기', exact: true }).waitFor()
}

async function moveRight({ page }) {
  await showHandle({ page })
  await page.getByRole('button', { name: '장바구니 옮기기', exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowRight')
}

async function moveAndDrop({ page }) {
  await moveRight({ page })
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /^처음 배치로/ }).waitFor()
}

async function pickSeveral({ page }) {
  await showHandle({ page })
  await page.getByRole('button', { name: '여러 장 선택' }).click()
  await page.locator('[data-item="payment"]').click()
}

async function showInOrder({ page, scene = 1 }) {
  await page.getByRole('tab', { name: '순서대로' }).click()
  await page.locator('canvas[data-film-state="ready"]').waitFor()
  const pause = page.getByRole('button', { name: '일시정지' })
  if (await pause.isVisible()) await pause.click()
  await page.getByRole('button', { name: new RegExp(`^${scene}번째 화면`) }).click()
  await page.getByText(/GIF 약/).waitFor()
}

async function chooseFilmArea({ page }) {
  await showInOrder({ page, scene: 4 })
  await page.getByRole('button', { name: '영역 고치기' }).click()
  for (let step = 0; step < 15; step += 1) await page.keyboard.press('Shift+ArrowLeft')
  for (let step = 0; step < 15; step += 1) await page.keyboard.press('Shift+ArrowUp')
}

async function showInOrderInTheDark({ page }) {
  await page.getByRole('button', { name: '미리보기 닫기' }).click()
  await page.getByRole('button', { name: '어두운 테마로 바꾸기' }).click()
  await page.getByRole('button', { name: '스토리라인 미리보기' }).click()
  await showInOrder({ page })
}

async function openSettings({ page }) {
  await page.getByRole('button', { name: '보기 설정', exact: true }).click()
  await page.getByRole('dialog', { name: '보기 설정' }).waitFor()
}

const pickImageStop = (stop) => async ({ page }) => {
  await openSettings({ page })
  await page.getByRole('slider', { name: '이미지 크기' }).fill(stop)
}

async function openFlowImage({ page }) {
  await page.getByRole('button', { name: '둘러보기 이미지', exact: true }).click()
  await page.getByRole('menuitem', { name: 'PNG 저장' }).waitFor()
}

async function saveFlowImage({ page }) {
  await openFlowImage({ page })
  await page.getByRole('menuitem', { name: 'PNG 저장' }).click()
  await page.locator('[data-flow-image-notice="saved"]').waitFor()
}

const MAP_DATA = '**/__featuremap/data.json'

async function emptyTheMap({ page }) {
  await page.route(MAP_DATA, async (route) => {
    const answer = await route.fetch()
    const data = await answer.json()
    const flows = data.document.flows.slice(0, 1).map((flow) => ({ ...flow, cards: [], edges: [] }))
    await route.fulfill({ response: answer, json: { ...data, document: { ...data.document, flows, versions: [] } } })
  })
}

const loseTheNetwork = ({ page }) => page.route(MAP_DATA, (route) => route.abort())

export default {
  launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL },
  waitFor: '[data-featuremap-viewer]',
  columns: { desktop: { viewport: { width: 1440, height: 900 } } },
  cards: {
    'view-settings': { afterOpen: openSettings },
    'view-settings-large': { afterOpen: pickImageStop('20') },
    'view-settings-small': { afterOpen: pickImageStop('0') },
    'flow-image': { afterOpen: openFlowImage },
    'flow-image-saved': { afterOpen: saveFlowImage },
    'no-screens': { beforeOpen: emptyTheMap },
    unreachable: { beforeOpen: loseTheNetwork, waitFor: '[role="alert"]' },
    'story-film': { afterOpen: showInOrder },
    'story-film-area': { afterOpen: chooseFilmArea },
    'story-film-dark': { afterOpen: showInOrderInTheDark },
    'move-handle': { afterOpen: showHandle },
    'move-dragging': { afterOpen: moveRight },
    'move-several': { afterOpen: pickSeveral },
    'move-after': { afterOpen: moveAndDrop },
    ...(readerUrl && {
      reader: { path: `${readerUrl}/?card=product-list` },
      'reader-broken': { path: `${readerUrl}/?card=receipt` },
      'reader-story': { path: `${readerUrl}/?storyline=first-order&card=product-list&step=3` },
      'reader-story-list': { path: `${readerUrl}/?storyline=first-order` },
      'reader-settings': { path: `${readerUrl}/?view=canvas`, afterOpen: openSettings },
      'phone-list': { path: `${readerUrl}/` },
    }),
    ...(manyUrl && { 'many-cards': { path: `${manyUrl}/` } }),
    ...(languagesUrl && {
      language: { path: `${languagesUrl}/`, afterOpen: openLanguages },
      'language-english': { path: `${languagesUrl}/?lang=en` },
      'language-japanese': { path: `${languagesUrl}/?lang=ja` },
      'language-detail': { path: `${languagesUrl}/?lang=ja&card=product-list` },
    }),
    ...(readerLanguagesUrl && {
      'reader-language': { path: `${readerLanguagesUrl}/?lang=ja`, afterOpen: openLanguages },
    }),
    ...(reusedUrl && {
      'reused-flow': { path: `${reusedUrl}/?flow=order` },
      'reused-all': { path: `${reusedUrl}/` },
      'reused-source': { path: `${reusedUrl}/?flow=sign-up`, afterOpen: openPlaces },
      'reused-detail': { path: `${reusedUrl}/?flow=order&card=sign-up-1&usein=order&use=join` },
      'reused-list': { path: `${reusedUrl}/?flow=order&view=list`, afterOpen: showPlace },
    }),
    ...(checksUrl && {
      linked: { path: `${checksUrl}/`, afterOpen: pickPayment },
      checks: { path: `${checksUrl}/` },
      'checks-detail': { path: `${checksUrl}/?view=list&card=payment` },
      'checks-problems': { path: `${checksUrl}/`, afterOpen: showOnlyProblems },
      'checks-list': { path: `${checksUrl}/?view=list` },
    }),
  },
}
