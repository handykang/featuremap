const DEMO_SHOT_ROOT = 'demo-shots'
const EXTERNAL_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

export type DemoShotDataset = 'photosorter' | 'chulgang'

function withTrailingSlash(base: string): string {
  return base.endsWith('/') ? base : `${base}/`
}

function createDemoImageResolver(dataset: DemoShotDataset) {
  return (imagePath: string, baseUrl: string = import.meta.env.BASE_URL): string => {
    if (EXTERNAL_URL.test(imagePath)) return imagePath
    const fileName = imagePath.replace(/^\/+/, '').replace(/^shots\//, '')
    return `${withTrailingSlash(baseUrl)}${DEMO_SHOT_ROOT}/${dataset}/${fileName}`
  }
}

export const resolvePhotoSorterImageUrl = createDemoImageResolver('photosorter')
export const resolveChulgangImageUrl = createDemoImageResolver('chulgang')
