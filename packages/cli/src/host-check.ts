import { isIP, isIPv4, isIPv6 } from 'node:net'

const HOST = /^(?:\[([0-9a-f:.]+)\]|([^\s:/?#@[\]\\]+))(?::(\d{1,5}))?$/
const LOOPBACK_NAMES = ['127.0.0.1', 'localhost', '::1']
const HTTP_PORT = 80
const MAX_PORT = 65_535

export interface OpenedAddress {
  host: string
  address: string
  port: number
}

function parseHost(header: string | undefined): { name: string; port: number } | null {
  const [, v6, name, port] = HOST.exec(header?.toLowerCase() ?? '') ?? []
  const parsed = { name: v6 ?? name ?? '', port: port === undefined ? HTTP_PORT : Number(port) }
  const isUsable = v6 === undefined ? name !== undefined : isIPv6(v6)
  return isUsable && parsed.port <= MAX_PORT ? parsed : null
}

const isLoopback = (address: string) => address === '::1' || (isIPv4(address) && address.startsWith('127.'))

/**
 * DNS rebinding points a name the attacker owns at this computer, so the Host it sends is always a name.
 * An IP address in Host is therefore safe, and a server opened to other devices accepts any of them.
 */
export function createHostCheck({ host, address, port }: OpenedAddress): (header: string | undefined) => boolean {
  const names = new Set([...LOOPBACK_NAMES, host.toLowerCase()])
  const isLocalOnly = isLoopback(address)
  return (header) => {
    const asked = parseHost(header)
    if (!asked) return false
    if (isLocalOnly) return names.has(asked.name) && asked.port === port
    return names.has(asked.name) || isIP(asked.name) !== 0
  }
}

export function describeRefusal(url: string): string {
  return [
    'featuremap dev refused this request: its Host header is not an address this server was opened with.',
    `- On this computer, open ${url}`,
    '- From another device, start it with --host 0.0.0.0 and open it by IP address.',
    '- To open it by a name, start it with --host <name>.',
    '',
  ].join('\n')
}
