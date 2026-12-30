import type { Language } from '@featuremap/schema/browser'
import type { PresetKey } from './dataset-param'

interface DemoText {
  pageTitle: string
  home: string
  loadJson: string
  loadFailed: string
  presets: Record<PresetKey, { label: string; title: string }>
}

export const DEMO_TEXT: Record<Language, DemoText> = {
  en: {
    pageTitle: 'featuremap demo',
    home: 'featuremap home page',
    loadJson: 'Load JSON',
    loadFailed: 'Failed to load JSON',
    presets: {
      photosorter: { label: 'PhotoSorter', title: 'PhotoSorter (Real Screenshots)' },
      shopfront: { label: 'Shopfront', title: 'Shopfront (Multi-file)' },
      single: { label: 'Single', title: 'Single-file' },
      chulgang: { label: '출강이오', title: '출강이오 (Korean sample)' },
    },
  },
  ko: {
    pageTitle: 'featuremap 데모',
    home: 'featuremap 소개 페이지',
    loadJson: 'JSON 불러오기',
    loadFailed: 'JSON을 불러오지 못했습니다',
    presets: {
      photosorter: { label: 'PhotoSorter', title: 'PhotoSorter (실제 스크린샷)' },
      shopfront: { label: 'Shopfront', title: 'Shopfront (여러 파일)' },
      single: { label: '파일 하나', title: 'Shopfront (파일 하나)' },
      chulgang: { label: '출강이오', title: '출강이오 (한국어 샘플)' },
    },
  },
  ja: {
    pageTitle: 'featuremap デモ',
    home: 'featuremap 紹介ページ',
    loadJson: 'JSONを読み込む',
    loadFailed: 'JSONを読み込めませんでした',
    presets: {
      photosorter: { label: 'PhotoSorter', title: 'PhotoSorter（実際のスクリーンショット）' },
      shopfront: { label: 'Shopfront', title: 'Shopfront（複数ファイル）' },
      single: { label: '1ファイル', title: 'Shopfront（1ファイル）' },
      chulgang: { label: '출강이오', title: '출강이오（韓国語のサンプル）' },
    },
  },
}
