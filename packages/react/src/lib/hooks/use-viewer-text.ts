import { VIEWER_TEXT, type ViewerText } from '../../model/viewer-text'
import { useLanguage } from './use-language'

export function useViewerText(): ViewerText {
  return VIEWER_TEXT[useLanguage()]
}
