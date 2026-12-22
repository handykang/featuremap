const PHOTOSORTER_SHOT_DIR = 'demo-shots/photosorter/'
const EXTERNAL_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

function withTrailingSlash(base: string): string {
  return base.endsWith('/') ? base : `${base}/`
}

export function resolvePhotoSorterImageUrl(
  imagePath: string,
  baseUrl: string = import.meta.env.BASE_URL,
): string {
  if (EXTERNAL_URL.test(imagePath)) return imagePath
  const fileName = imagePath.replace(/^\/+/, '').replace(/^shots\//, '')
  return `${withTrailingSlash(baseUrl)}${PHOTOSORTER_SHOT_DIR}${fileName}`
}
