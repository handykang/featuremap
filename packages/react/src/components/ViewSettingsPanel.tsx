import { Settings2, X } from 'lucide-react'
import { useId, useRef, type ReactNode, type RefObject } from 'react'
import { useDismiss } from '../lib/hooks/use-dismiss'
import { useFocusTrap } from '../lib/hooks/use-focus-trap'
import { useIsDeviceMotionReduced } from '../lib/hooks/use-reduced-motion'
import type { ThemeSetting } from '../lib/hooks/use-theme-setting'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { useIsReader } from '../lib/reader'
import { cn } from '../lib/utils'
import { useViewSettingsControls } from '../lib/view-settings'
import { IMAGE_PERCENT, type ImageFit, type OpeningViewSetting } from '../model/view-settings'
import type { Language, ViewerTextKey } from '../model/viewer-text'
import { RangeSlider } from '../ui/range-slider'
import { Switch } from '../ui/switch'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { Tooltip } from '../ui/tooltip'
import { LanguageSelect } from './LanguageSelect'

const IMAGE_FITS: ReadonlyArray<Option<ImageFit>> = [['auto', 'fitAuto'], ['fill', 'fitFill']]
const THEMES: ReadonlyArray<Option<ThemeSetting>> = [['light', 'themeLight'], ['dark', 'themeDark'], ['system', 'themeDevice']]
const OPENING_VIEWS: ReadonlyArray<Option<OpeningViewSetting>> = [['canvas', 'canvas'], ['list', 'list']]
const { smallest, largest, step } = IMAGE_PERCENT
const SCALE_MARKS = [smallest, (smallest + largest) / 2, largest]

type Option<T extends string> = readonly [value: T, label: ViewerTextKey]

export interface ViewSettingsButtonProps {
  isOpen: boolean
  buttonRef: RefObject<HTMLButtonElement | null>
  onToggle: () => void
  className?: string
}

export function ViewSettingsButton({ isOpen, buttonRef, onToggle, className }: ViewSettingsButtonProps) {
  const t = useViewerText()
  return (
    <Tooltip content={t('viewSettings')} side="bottom">
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('viewSettings')}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={onToggle}
        className={cn(
          'inline-flex size-8 shrink-0 items-center justify-center rounded-lg border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96]',
          isOpen ? 'border-primary bg-accent text-primary' : 'border-border bg-muted/70 text-foreground hover:bg-muted',
          className,
        )}
      >
        <Settings2 aria-hidden className="size-4" />
      </button>
    </Tooltip>
  )
}

export interface ViewSettingsPanelProps {
  buttonRef: RefObject<HTMLButtonElement | null>
  languages: readonly Language[]
  language: Language
  defaultLanguage: Language
  onPickLanguage: (language: Language) => void
  onClose: () => void
}

export function ViewSettingsPanel({ buttonRef, languages, language, defaultLanguage, onPickLanguage, onClose }: ViewSettingsPanelProps) {
  const t = useViewerText()
  const isReader = useIsReader()
  const { settings, theme, isUnsaved, change, pickTheme, reset } = useViewSettingsControls()
  const isDeviceReduced = useIsDeviceMotionReduced()
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useDismiss(true, onClose, panelRef, { escape: false, ignore: (target) => buttonRef.current?.contains(target) ?? false })
  useFocusTrap(true, panelRef, { onEscape: onClose })

  const resetAll = () => {
    reset()
    if (languages.length > 0 && language !== defaultLanguage) onPickLanguage(defaultLanguage)
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-view-settings=""
      className="absolute top-3 right-3 z-40 flex max-h-[calc(100%-24px)] w-[348px] max-w-[calc(100%-16px)] flex-col overflow-hidden rounded-2xl border border-border-strong bg-popover text-popover-foreground shadow-xl outline-none @max-[639px]:inset-x-2 @max-[639px]:top-auto @max-[639px]:bottom-2 @max-[639px]:max-h-[56%] @max-[639px]:w-auto"
    >
      <div className="flex shrink-0 items-center justify-between py-2.5 pr-2.5 pl-4">
        <h2 id={titleId} className="text-[14px] font-bold tracking-tight">
          {t('viewSettings')}
        </h2>
        <button
          type="button"
          aria-label={t('closeSettings')}
          onClick={onClose}
          className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-10"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
        <Section title={t('settingsCards')}>
          <div className="pt-1 pb-2">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-medium">{t('imageSize')}</span>
              <span className="font-semibold text-primary tabular-nums dark:text-(--fm-current)">{settings.imagePercent}%</span>
            </div>
            <RangeSlider
              value={settings.imagePercent}
              min={smallest}
              max={largest}
              step={step}
              ariaLabel={t('imageSize')}
              valueText={`${settings.imagePercent}%`}
              onChange={(imagePercent) => change({ imagePercent })}
              className="mt-1"
            />
            <div aria-hidden className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
              {SCALE_MARKS.map((mark) => (
                <span key={mark}>{mark}%</span>
              ))}
            </div>
          </div>
          <Row label={t('imageFit')} hint={t('fitAutoHint')}>
            <Choice label={t('imageFit')} value={settings.imageFit} options={IMAGE_FITS} onChange={(imageFit) => change({ imageFit })} />
          </Row>
          {!isReader && (
            <>
              <Toggle label={t('screenNumbers')} isOn={settings.areCodesShown} onChange={(areCodesShown) => change({ areCodesShown })} />
              <Toggle
                label={t('whoAndAddress')}
                isOn={settings.areWhoAndRouteShown}
                onChange={(areWhoAndRouteShown) => change({ areWhoAndRouteShown })}
              />
            </>
          )}
        </Section>

        <Section title={t('settingsLines')}>
          <Toggle
            label={t('lineNames')}
            hint={t('lineNamesHint')}
            isOn={settings.areLineNamesShown}
            onChange={(areLineNamesShown) => change({ areLineNamesShown })}
          />
        </Section>

        <Section title={t('settingsScreen')}>
          {theme && (
            <Row label={t('theme')}>
              <Choice label={t('theme')} value={theme.setting} options={THEMES} onChange={pickTheme} />
            </Row>
          )}
          {!isReader && (
            <Row label={t('openingView')}>
              <Choice label={t('openingView')} value={settings.openingView} options={OPENING_VIEWS} onChange={(openingView) => change({ openingView })} />
            </Row>
          )}
          <Toggle
            label={t('reduceMotion')}
            hint={isDeviceReduced ? t('motionFromDevice') : undefined}
            isOn={isDeviceReduced || settings.isMotionReduced}
            isDisabled={isDeviceReduced}
            onChange={(isMotionReduced) => change({ isMotionReduced })}
          />
          {languages.length > 0 && (
            <Row label={t('language')}>
              <LanguageSelect languages={languages} language={language} onChange={onPickLanguage} isNameAlwaysShown />
            </Row>
          )}
        </Section>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border py-2 pr-2.5 pl-4">
        <p role="status" className="min-w-0 text-[11.5px] text-muted-foreground">
          {t(isUnsaved ? 'settingsUnsaved' : 'savedInBrowser')}
        </p>
        <button
          type="button"
          onClick={resetAll}
          className="h-8 shrink-0 cursor-pointer rounded-lg px-2 text-[12.5px] font-semibold text-primary outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10 dark:text-(--fm-current)"
        >
          {t('resetSettings')}
        </button>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <section role="group" aria-labelledby={titleId} className="border-border py-2 not-first:border-t first:pt-0">
      <h3 id={titleId} className="text-[11.5px] font-medium text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <div className="text-[13px] font-medium keep-words">{label}</div>
        {hint && <div className="text-[11.5px] leading-snug text-muted-foreground keep-words">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

interface ToggleProps {
  label: string
  hint?: string
  isOn: boolean
  isDisabled?: boolean
  onChange: (isOn: boolean) => void
}

function Toggle({ label, hint, isOn, isDisabled, onChange }: ToggleProps) {
  return (
    <Row label={label} hint={hint}>
      <Switch
        checked={isOn}
        onCheckedChange={onChange}
        disabled={isDisabled}
        ariaLabel={hint ? `${label}, ${hint}` : label}
        className="shrink-0 [&_button]:h-6 [&_button]:w-10 [&_button]:px-0.5"
      />
    </Row>
  )
}

interface ChoiceProps<T extends string> {
  label: string
  value: T
  options: ReadonlyArray<Option<T>>
  onChange: (value: T) => void
}

function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  const t = useViewerText()
  return (
    <Tabs value={value} onValueChange={onChange} variant="segment" className="shrink-0">
      <TabsList aria-label={label} className="h-8 rounded-lg bg-muted p-0.5">
        {options.map(([option, optionLabel]) => (
          <TabsTrigger
            key={option}
            value={option}
            className="h-7 rounded-md px-2.5 text-xs font-medium"
            indicatorClassName="bg-card shadow-sm dark:bg-white/14"
            labelClassName="text-foreground"
          >
            {t(optionLabel)}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
