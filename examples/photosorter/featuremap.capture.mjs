import { fileURLToPath } from 'node:url'

const samplePhotos = ['landing-v1.0', 'export-v1.0', 'ai-results-v1.0'].map((name) =>
  fileURLToPath(new URL(`shots/${name}.webp`, import.meta.url)),
)

const openOrganize = ({ page }) => page.getByRole('button', { name: '정리하기', exact: true }).click()

async function pickPhotosByDate({ page }) {
  await page.getByRole('tab', { name: '날짜별' }).click()
  await page.locator('input[type=file]').first().setInputFiles(samplePhotos)
  await page.getByRole('button', { name: '정리하기', exact: true }).waitFor()
}

/** @type {import('@featuremap/cli').CaptureConfig} */
export default {
  baseUrl: 'https://photosorter.handykang.com',
  theme: 'light',
  mask: ['.leaflet-container'],
  hide: ['div.fixed:has([aria-label="알림 닫기"])'],
  cards: {
    export: { afterOpen: openOrganize },
    'date-result': { path: '/', afterOpen: pickPhotosByDate },
    'date-folders': {
      path: '/',
      afterOpen: async (step) => {
        await pickPhotosByDate(step)
        await openOrganize(step)
      },
    },
  },
}
