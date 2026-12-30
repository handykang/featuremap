import { describe, expect, it } from 'vitest'
import { UI_MESSAGES } from '../src/lib/ui-messages'
import { VIEWER_MESSAGES } from '../src/model/viewer-text'
import { alertMessages } from '../src/ui/alert'
import { beforeAfterSliderMessages } from '../src/ui/before-after-slider'
import { codeBlockMessages } from '../src/ui/code-block'
import { commandPaletteMessages } from '../src/ui/command-palette'
import { copyButtonMessages } from '../src/ui/copy-button'
import { drawerMessages } from '../src/ui/drawer'
import { fileDiffMessages } from '../src/ui/file-diff'
import { imageViewerMessages } from '../src/ui/morphing-lightbox'
import { sortableListMessages } from '../src/ui/sortable-list'
import { tabsMessages } from '../src/ui/tabs'
import { themeToggleMessages } from '../src/ui/theme-toggle'

const UI_DEFAULTS = {
  alert: alertMessages,
  beforeAfterSlider: beforeAfterSliderMessages,
  codeBlock: codeBlockMessages,
  commandPalette: commandPaletteMessages,
  CopyButton: copyButtonMessages,
  drawer: drawerMessages,
  fileDiff: fileDiffMessages,
  imageViewer: imageViewerMessages,
  sortableList: sortableListMessages,
  tabs: tabsMessages,
  themeToggle: themeToggleMessages,
}

const PLACEHOLDERS_AND_NAMES = /\{\w+\}|\bv(?=\{)|\bv\d|\b(?:featuremap|JSON|PNG|GIF|MP4|MB|Shift|Git|Home|End)(?![A-Za-z])/g

const textsOf = (messages: object) => Object.values(messages).flatMap((value) => (typeof value === 'string' ? [value] : Object.values(value as object)))

describe('one language per screen', () => {
  it.each([['viewer', VIEWER_MESSAGES.en], ['shared parts', UI_DEFAULTS]])('has no Korean in the English texts of the %s', (_name, messages) => {
    expect(textsOf(messages).filter((text) => /[가-힣]/.test(text))).toEqual([])
  })

  it.each([['viewer', VIEWER_MESSAGES.ko], ['shared parts', UI_MESSAGES.ko]])('has no English in the Korean texts of the %s', (_name, messages) => {
    expect(textsOf(messages).filter((text) => /[A-Za-z]/.test(text.replace(PLACEHOLDERS_AND_NAMES, '')))).toEqual([])
  })

  it.each([['viewer', VIEWER_MESSAGES.ja], ['shared parts', UI_MESSAGES.ja]])('has neither Korean nor English in the Japanese texts of the %s', (_name, messages) => {
    expect(textsOf(messages).filter((text) => /[가-힣A-Za-z]/.test(text.replace(PLACEHOLDERS_AND_NAMES, '').replace(/Markdown/g, '')))).toEqual([])
  })

  it.each(['ko', 'ja'] as const)('translates every text of the shared parts into %s', (language) => {
    const keysOf = (messages: object) => Object.entries(messages).flatMap(([part, texts]) => Object.keys(texts as object).map((key) => `${part}.${key}`)).sort()

    expect(keysOf(UI_MESSAGES[language])).toEqual(keysOf(UI_DEFAULTS))
  })
})
