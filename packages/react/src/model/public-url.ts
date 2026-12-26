const PRIVATE_HOST =
  /^(?:localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[(?:::1?|f[cd][0-9a-f]{2}:.*|fe80:.*)\]$)|\.(?:local|localhost|internal|test|lan)$/i

export function isPublicUrl(url: string): boolean {
  if (!URL.canParse(url)) return false
  const { protocol, hostname } = new URL(url)
  if (protocol !== 'https:' && protocol !== 'http:') return false
  const isNamedHost = hostname.includes('.') || hostname.startsWith('[')
  return isNamedHost && !PRIVATE_HOST.test(hostname)
}
