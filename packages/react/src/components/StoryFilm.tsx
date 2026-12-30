import { Crop, Film as FilmIcon, ImagePlay, LoaderCircle, Pause, Play, RotateCcw, X } from 'lucide-react'
import { useReducedMotion } from '../lib/hooks/use-reduced-motion'
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useFilmPlayer } from '../lib/hooks/use-film-player'
import { useCanSaveVideo, useFilmSaving, useGifSize, type FilmSaving } from '../lib/hooks/use-film-saving'
import { useRefocus } from '../lib/hooks/use-refocus'
import { useStoryFilm, type ChosenAreas, type StoryFilmInput } from '../lib/hooks/use-story-film'
import { useViewerText } from '../lib/hooks/use-viewer-text'
import { cn } from '../lib/utils'
import type { Rect } from '../model/minimap'
import { FILM_SPEEDS, sceneKey, type FilmSpeed } from '../model/story-film'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { FilmAreaEditor } from './FilmAreaEditor'
import { ExportButton, Option } from './StoryControls'

export interface StoryFilmProps extends Pick<StoryFilmInput, 'heading' | 'versionLabel' | 'panels' | 'fallbackAspect' | 'mode' | 'resolveImageUrl'> {
  fileName: string
  description: string
  chosenAreas: ChosenAreas
  onChooseAreas: (areas: ChosenAreas) => void
}

const SAVING_TEXT = { gif: 'savingGif', mp4: 'savingVideo' } as const

const CONTROL =
  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium outline-none transition-[background-color,scale] hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] disabled:opacity-40'

export default function StoryFilm({ fileName, description, chosenAreas, onChooseAreas, heading, versionLabel, panels, fallbackAspect, mode, resolveImageUrl }: StoryFilmProps) {
  const t = useViewerText()
  const shouldReduceMotion = useReducedMotion()
  const bodyRef = useRef<HTMLDivElement>(null)
  const [speed, setSpeed] = useState<FilmSpeed>('normal')
  const [isEnlarging, setIsEnlarging] = useState(true)
  const [isEditing, setIsEditing] = useState(false)

  const input = useMemo<StoryFilmInput>(
    () => ({ heading, versionLabel, panels, fallbackAspect, mode, resolveImageUrl, label: t, speed, isEnlarging, chosenAreas }),
    [heading, versionLabel, panels, fallbackAspect, mode, resolveImageUrl, t, speed, isEnlarging, chosenAreas],
  )
  const { state, isCurrent } = useStoryFilm(input, bodyRef)
  const look = state.status === 'ready' ? state.look : null
  const film = look?.film ?? null
  const player = useFilmPlayer(look, { startsPlaying: !shouldReduceMotion, isShowingWhole: isEditing })
  const saving = useFilmSaving(look, fileName)
  const gifBytes = useGifSize(look)
  const canSaveVideo = useCanSaveVideo(look)

  const panel = panels[player.index]
  const key = panel ? sceneKey(panel, player.index) : ''
  const picture = film?.scenes[player.index]?.pictures.at(-1)
  const canEdit = isCurrent && isEnlarging && Boolean(picture?.whole)

  const chooseArea = (area: Rect | null) => {
    const next = new Map(chosenAreas)
    if (area) next.set(key, area)
    else next.delete(key)
    onChooseAreas(next)
  }

  const isReady = film !== null && film.scenes.length > 0
  const canSave = isReady && isCurrent
  const isSaving = saving.current !== null
  const footerRef = useRef<HTMLElement>(null)
  const areaHintId = useId()
  useRefocus(bodyRef, '[data-edit-area]', isEditing)
  useRefocus(footerRef, 'button', isSaving)
  const stopEditingOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !isEditing) return
    event.preventDefault()
    event.stopPropagation()
    setIsEditing(false)
  }
  const giveBackArea = () => {
    chooseArea(null)
    bodyRef.current?.querySelector<HTMLElement>('[data-film-area]')?.focus()
  }
  const lengthText = film && t(film.scenes.length === 1 ? 'oneScreenLength' : 'screensLength', { count: film.scenes.length, seconds: film.seconds.toFixed(1) })
  const notice = [
    state.status === 'failed' ? t('exportFailed') : '',
    state.status === 'ready' && state.unreadableCount > 0
      ? t(state.unreadableCount === 1 ? 'oneImageLeftOut' : 'imagesLeftOut', { count: state.unreadableCount })
      : '',
    canSaveVideo === false ? t('noVideo') : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <div ref={bodyRef} onKeyDown={stopEditingOnEscape} data-drawer-no-drag className="flex min-h-0 flex-1 flex-col gap-3 bg-muted/50 p-4 max-sm:p-3">
        <div className="grid min-h-0 flex-1 place-items-center [container-type:size]">
          <div
            className="relative"
            style={film ? { aspectRatio: `${film.width} / ${film.height}`, width: `min(100cqw, ${(film.width / film.height) * 100}cqh)` } : { width: '100cqw', height: '100cqh' }}
          >
            <canvas
              ref={player.canvasRef}
              role="img"
              aria-label={description}
              data-film-state={state.status}
              data-film-scene={player.index + 1}
              className={cn(
                'block size-full rounded-2xl border border-border bg-muted transition-opacity duration-150 motion-reduce:transition-none',
                !isReady && 'opacity-0',
              )}
            />
            {film?.bars.map((bar, index) => (
              <button
                key={index}
                type="button"
                aria-label={t('goToScene', { number: index + 1, title: film.scenes[index]!.title })}
                aria-current={index === player.index ? 'step' : undefined}
                onClick={() => player.goTo(index)}
                className="absolute cursor-pointer rounded-md outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  left: `${(bar.x / film.width) * 100}%`,
                  width: `${(bar.width / film.width) * 100}%`,
                  top: `${((bar.y - 22) / film.height) * 100}%`,
                  height: `${((bar.height + 44) / film.height) * 100}%`,
                }}
              />
            ))}
            {isEditing && film && picture?.whole && (
              <FilmAreaEditor
                key={key}
                picture={picture.whole}
                film={film}
                hintId={areaHintId}
                area={chosenAreas.get(key) ?? picture.area}
                onChange={chooseArea}
                onDone={() => setIsEditing(false)}
              />
            )}
            {state.status === 'loading' && !film && (
              <LoaderCircle aria-hidden className="absolute inset-0 m-auto size-6 animate-spin text-muted-foreground motion-reduce:animate-none" />
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {isEditing ? (
            <>
              <p id={areaHintId} className="text-xs text-muted-foreground">{t('areaHint')}</p>
              <span className="flex gap-2">
                <button type="button" disabled={!chosenAreas.has(key)} onClick={giveBackArea} className={CONTROL}>
                  <RotateCcw className="size-3.5" />
                  {t('areaAuto')}
                </button>
                <button type="button" onClick={() => setIsEditing(false)} className={cn(CONTROL, 'border-primary bg-primary text-primary-foreground hover:bg-primary/90')}>
                  {t('areaDone')}
                </button>
              </span>
            </>
          ) : (
            <>
              <button type="button" disabled={!isReady} onClick={() => player.setPlaying(!player.isPlaying)} className={CONTROL}>
                {player.isPlaying ? <Pause className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />}
                {t(player.isPlaying ? 'pause' : 'play')}
              </button>
              <Tabs value={speed} onValueChange={setSpeed} variant="segment">
                <TabsList aria-label={t('filmSpeed')} className="h-8 rounded-lg bg-muted p-0.5">
                  {FILM_SPEEDS.map((value) => (
                    <TabsTrigger key={value} value={value} className="h-7 rounded-md px-2.5 text-xs font-medium">
                      {t(value)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <Option label={t('enlargeContent')} isOn={isEnlarging} onChange={setIsEnlarging} />
              <button type="button" data-edit-area disabled={!canEdit} onClick={() => setIsEditing(true)} className={CONTROL}>
                <Crop className="size-3.5" />
                {t('editArea')}
              </button>
            </>
          )}
        </div>
      </div>

      <footer ref={footerRef} className="flex min-h-[61px] shrink-0 flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        {saving.current ? (
          <SavingProgress current={saving.current} onCancel={saving.cancel} />
        ) : (
          <>
            <ExportButton icon={ImagePlay} label={t('saveGif')} isPrimary isDisabled={!canSave} onClick={() => saving.save('gif')} />
            <ExportButton icon={FilmIcon} label={t('saveVideo')} isDisabled={!canSave || !canSaveVideo} onClick={() => saving.save('mp4')} />
          </>
        )}
        <p className="min-h-[18px] text-[12px] text-muted-foreground tabular-nums max-sm:basis-full" data-film-length>
          {lengthText}
          {gifBytes !== null && ` · ${t('gifSize', { size: Math.max(0.1, gifBytes / 1e6).toFixed(1) })}`}
        </p>
        {notice && <p className="text-[12px] text-muted-foreground">{notice}</p>}
        <p role="status" aria-live="polite" className="ml-auto text-[12px] font-medium text-foreground">
          {saving.message && t(saving.message)}
          {saving.current && <span className="sr-only">{t(SAVING_TEXT[saving.current.format])}</span>}
        </p>
      </footer>
    </>
  )
}

function SavingProgress({ current: { format, percent }, onCancel }: { current: NonNullable<FilmSaving['current']>; onCancel: () => void }) {
  const t = useViewerText()
  const label = t(SAVING_TEXT[format])
  return (
    <>
      <span className="text-[12.5px] font-semibold tabular-nums">
        {label} {percent}%
      </span>
      <span
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 w-36 overflow-hidden rounded-full bg-muted-foreground/25"
      >
        <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </span>
      <ExportButton icon={X} label={t('cancelSaving')} onClick={onCancel} />
    </>
  )
}
