import korean from './korean.capture.mjs'
import { drawSamplePhotos } from './sample-photos.mjs'

const SORTING_TIMEOUT_MS = 180_000
const LABELS = {
  organize: 'Organize',
  byDate: 'By date',
  travel: 'Travel',
  itinerary: 'Itinerary',
  choosePhotos: 'Choose photos',
  batchName: 'Batch name',
  folderPerDay: 'One folder per day',
}

const button = (name) => (page) => page.getByRole('button', { name, exact: true })
const tab = (name) => (page) => page.getByRole('tab', { name, exact: true })
const folderPerDay = (page) => page.getByRole('radio', { name: LABELS.folderPerDay })

const pickPhotosUnder = (tabName) => async ({ page }) => {
  await tab(tabName)(page).click()
  await page.locator('input[type=file]').first().setInputFiles(await drawSamplePhotos(page))
  await button(LABELS.organize)(page).waitFor({ timeout: SORTING_TIMEOUT_MS })
}

const pickPhotosByCategory = async (step) => {
  await pickPhotosUnder(LABELS.travel)(step)
  await tab(LABELS.itinerary)(step.page).click()
}

const [chooseDate, choosePhotos, nameBatch, organize, previewFolders] = korean.replays['date-organize'].steps

/** @type {import('@featuremap/cli').CaptureConfig} */
export default {
  ...korean,
  locale: 'en-US',
  hide: ['div.fixed:has([aria-label="Dismiss notification"])'],
  cards: {
    'ai-results': { ...korean.cards['ai-results'], afterOpen: pickPhotosByCategory },
    export: {
      ...korean.cards.export,
      afterOpen: async (step) => {
        await pickPhotosByCategory(step)
        await button(LABELS.organize)(step.page).click()
      },
    },
    'date-result': { afterOpen: pickPhotosUnder(LABELS.byDate) },
    'date-folders': {
      afterOpen: async (step) => {
        await pickPhotosUnder(LABELS.byDate)(step)
        await button(LABELS.organize)(step.page).click()
        await folderPerDay(step.page).click()
      },
    },
  },
  replays: {
    'date-organize': {
      title: 'Sort by date',
      path: '/',
      steps: [
        { ...chooseDate, title: 'Choose “By date”', click: tab(LABELS.byDate) },
        { ...choosePhotos, title: 'Choose photos', chooseFiles: button(LABELS.choosePhotos) },
        { ...nameBatch, title: 'Name the batch', type: (page) => page.getByLabel(LABELS.batchName), value: 'Summer trip' },
        { ...organize, title: 'Press “Organize”', click: button(LABELS.organize) },
        { ...previewFolders, title: 'One folder per day', click: folderPerDay },
      ],
    },
  },
}
