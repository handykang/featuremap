const readerUrl = process.env.VIEWER_MAP_READER_URL
const manyUrl = process.env.VIEWER_MAP_MANY_URL
const languagesUrl = process.env.VIEWER_MAP_LANGUAGES_URL
const readerLanguagesUrl = process.env.VIEWER_MAP_READER_LANGUAGES_URL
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

export default {
  launchOptions: { channel: process.env.FEATUREMAP_E2E_CHANNEL },
  waitFor: '[data-featuremap-viewer]',
  columns: { desktop: { viewport: { width: 1440, height: 900 } } },
  cards: {
    ...(readerUrl && {
      reader: { path: `${readerUrl}/?card=product-list` },
      'reader-broken': { path: `${readerUrl}/?card=receipt` },
      'reader-story': { path: `${readerUrl}/?storyline=first-order&card=product-list&step=3` },
      'reader-story-list': { path: `${readerUrl}/?storyline=first-order` },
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
    ...(checksUrl && {
      linked: { path: `${checksUrl}/`, afterOpen: pickPayment },
      checks: { path: `${checksUrl}/` },
      'checks-detail': { path: `${checksUrl}/?view=list&card=payment` },
      'checks-problems': { path: `${checksUrl}/`, afterOpen: showOnlyProblems },
      'checks-list': { path: `${checksUrl}/?view=list` },
    }),
  },
}
