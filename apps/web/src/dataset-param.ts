export const PRESET_KEYS = ['photosorter', 'chulgang', 'shopfront', 'single'] as const

export type PresetKey = (typeof PRESET_KEYS)[number]

export const DEFAULT_PRESET: PresetKey = 'photosorter'

const LEGACY_ALIASES: Readonly<Record<string, PresetKey>> = { multi: 'shopfront' }

export function parseDatasetParam(value: string | null): PresetKey {
  if (value === null) return DEFAULT_PRESET
  const alias = LEGACY_ALIASES[value]
  if (alias) return alias
  return PRESET_KEYS.find((key) => key === value) ?? DEFAULT_PRESET
}

export function withDatasetParam(href: string, dataset: PresetKey): string {
  const url = new URL(href)
  url.searchParams.set('dataset', dataset)
  return url.toString()
}
