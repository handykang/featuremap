import type { FeatureMap } from '@featuremap/schema/browser'

export type MapSize = 5 | 8 | 14 | 22 | 47 | 60

export function makeSizedMap(size: MapSize, lang: 'ko' | 'en'): FeatureMap
export function writeSizedMap(folder: string, size: MapSize, lang: 'ko' | 'en'): Promise<string>
