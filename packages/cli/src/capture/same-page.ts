const LANGUAGE_PREFIX = /^\/[a-z]{2}(?:-[A-Za-z]{2,4})?(?=\/|$)/

function normalize(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/'
}

export function isSamePage(requested: string, opened: string): boolean {
  const expected = new URL(requested)
  const actual = new URL(opened)
  if (expected.origin !== actual.origin) return false
  const expectedPath = normalize(expected.pathname)
  return [actual.pathname, actual.pathname.replace(LANGUAGE_PREFIX, '')].map(normalize).includes(expectedPath)
}
