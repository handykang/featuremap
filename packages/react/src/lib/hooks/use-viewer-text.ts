import { VIEWER_TEXT, type ViewerText } from '../../model/viewer-text'
import { useLocale } from '../i18n'

export function useViewerText(): ViewerText {
  return VIEWER_TEXT[useLocale().locale === 'ko' ? 'ko' : 'en']
}
