const PRIVATE_IPV4 = /^(?:0|10|127|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01]))\./
const IPV4 = /^\d+\.\d+\.\d+\.\d+$/
const PRIVATE_IPV6 = /^\[(?:::1?|::ffff:.*|f[cd][0-9a-f]{2}:.*|fe[89ab][0-9a-f]:.*)\]$/
const PRIVATE_NAME = /(?:^|\.)(?:local|localhost|internal|test|lan)\.?$/

function isPrivateHost(hostname: string): boolean {
  if (hostname.startsWith('[')) return PRIVATE_IPV6.test(hostname)
  if (IPV4.test(hostname)) return PRIVATE_IPV4.test(hostname)
  return !hostname.includes('.') || PRIVATE_NAME.test(hostname)
}

export function isPublicUrl(url: string): boolean {
  if (!URL.canParse(url)) return false
  const { protocol, hostname } = new URL(url)
  return (protocol === 'https:' || protocol === 'http:') && !isPrivateHost(hostname)
}
