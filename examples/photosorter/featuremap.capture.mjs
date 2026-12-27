import { drawSamplePhotos } from './sample-photos.mjs'

const MODEL_HOSTS = /(^|\.)(huggingface\.co|hf\.co)$/
const SORTING_TIMEOUT_MS = 180_000

const openOrganize = ({ page }) => page.getByRole('button', { name: '정리하기', exact: true }).click()

async function pickPhotos({ page }) {
  await page.locator('input[type=file]').first().setInputFiles(await drawSamplePhotos(page))
  await page.getByRole('button', { name: '정리하기', exact: true }).waitFor({ timeout: SORTING_TIMEOUT_MS })
}

async function pickPhotosByDate(step) {
  await step.page.getByRole('tab', { name: '날짜별' }).click()
  await pickPhotos(step)
}

async function pickPhotosByCategory(step) {
  await step.page.getByRole('tab', { name: '여행', exact: true }).click()
  await pickPhotos(step)
  await step.page.getByRole('tab', { name: '일정표' }).click()
}

async function previewDailyFolders(step) {
  await pickPhotosByDate(step)
  await openOrganize(step)
  await step.page.getByRole('radio', { name: '하루마다 한 폴더' }).click()
}

const allowModelDownload = ({ page }) =>
  page.route((url) => MODEL_HOSTS.test(url.hostname), (route) => route.continue())

const allowOnlyTheApp = ({ page, baseUrl }) =>
  page.route(
    (url) => /^https?:$/.test(url.protocol) && url.origin !== new URL(baseUrl).origin,
    (route) => route.abort(),
  )

const button = (name) => (page) => page.getByRole('button', { name, exact: true })

const showFolderPreview = async (page) => {
  await page.waitForTimeout(500)
  for (let turn = 0; turn < 16; turn += 1) {
    await page.mouse.wheel(0, 45)
    await page.waitForTimeout(30)
  }
}

/** @type {import('@featuremap/cli').CaptureConfig} */
export default {
  baseUrl: 'https://photosorter.handykang.com',
  theme: 'light',
  viewport: { width: 1120, height: 700 },
  deviceScaleFactor: 1.25,
  mask: ['.leaflet-container'],
  hide: ['div.fixed:has([aria-label="알림 닫기"])'],
  beforeOpen: allowOnlyTheApp,
  cards: {
    'ai-results': { beforeOpen: allowModelDownload, afterOpen: pickPhotosByCategory },
    export: {
      beforeOpen: allowModelDownload,
      afterOpen: async (step) => {
        await pickPhotosByCategory(step)
        await openOrganize(step)
      },
    },
    'date-result': { afterOpen: pickPhotosByDate },
    'date-folders': { afterOpen: previewDailyFolders },
  },
  replays: {
    'date-organize': {
      title: '날짜별로 나누기',
      path: '/ko/',
      steps: [
        { card: 'landing', title: '날짜별 고르기', click: (page) => page.getByRole('tab', { name: '날짜별' }) },
        { card: 'landing', title: '사진 고르기', chooseFiles: button('사진 고르기'), files: drawSamplePhotos },
        { card: 'date-result', title: '묶음 이름 쓰기', type: (page) => page.getByLabel('묶음 이름'), value: '여름 여행' },
        { card: 'date-result', title: '정리하기 누르기', click: button('정리하기') },
        {
          card: 'date-folders',
          title: '하루마다 한 폴더로 바꾸기',
          click: (page) => page.getByRole('radio', { name: '하루마다 한 폴더' }),
          after: showFolderPreview,
        },
      ],
    },
  },
}
