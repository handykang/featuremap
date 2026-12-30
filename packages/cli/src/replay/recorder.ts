import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ReplayAction, ReplayStep } from '@featuremap/schema'
import type { Browser, Locator, Page } from 'playwright'
import { describeFailure, openContext, waitForFontsAndImages, waitForQuietNetwork } from '../capture/browser.js'
import type { ReplayFiles, ReplayStepPlan, ResolvedSettings } from '../capture/config.js'
import { hideWithStyle, isPasswordField, seedRandom, selectInsideEditor, watchText } from '../capture/in-page.js'
import { explainScreencastFailure, firstLine, launchChromium, messageLines, type BrowserSource } from '../capture/launch.js'
import { UsageError } from '../io.js'
import { withinTime } from '../within-time.js'
import { fitToVideo, type RecordingPlan } from './plan.js'

export interface Recording {
  video: Buffer
  size: { width: number; height: number }
  steps: ReplayStep[]
}

export type RecordReplay = (source: BrowserSource, plan: RecordingPlan) => Promise<Recording>

interface Point {
  x: number
  y: number
}

interface Stage {
  page: Page
  viewport: { width: number; height: number }
  pointer: Point
  secondsSinceStart: () => number
  stepTimeout: number
}

const FRAMES_PER_SECOND = 30
const STEP_TIMEOUT_MS = 20_000
const FIRST_FRAME_TIMEOUT_MS = 15_000
const SAVE_VIDEO_TIMEOUT_MS = 60_000
const CLOSE_TIMEOUT_MS = 10_000
const CUSTOM_STEP_TIMEOUT_MS = 300_000
const LOOK_BEFORE_ACTING_MS = 700
const POINTER_GLIDE_MS = 600
const POINTER_GLIDE_MOVES = 24
const FILE_DIALOG_MS = 900
const END_OF_TEXT_KEY = process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'
const TYPING_DELAY_MS = 170
const TEXT_CHANGE_TIMEOUT_MS = 1_000
const TEXT_CHANGE_INTERVAL_MS = 50
const SETTLE_ON_SAME_CARD_MS = 900
const SETTLE_BEFORE_NEXT_CARD_MS = 350
const SETTLE_AT_THE_END_MS = 1_800
const SCREEN_CHANGE_MS = 500
const TEXT_START_INSET = 64
const HIDDEN_CHARACTER = '•'

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds))
const roundTo = (digits: number) => (value: number) => Math.round(value * 10 ** digits) / 10 ** digits
const roundSeconds = roundTo(3)
const roundFraction = roundTo(4)
const clampFraction = (value: number) => roundFraction(Math.min(1, Math.max(0, value)))

function targetOf(step: ReplayStepPlan, page: Page): Locator {
  if ('click' in step) return step.click(page)
  return 'type' in step ? step.type(page) : step.chooseFiles(page)
}

async function pressPointOf(target: Locator, step: ReplayStepPlan): Promise<{ onPage: Point; inTarget: Point }> {
  const box = await target.boundingBox()
  if (!box) throw new UsageError('the target is not visible')
  const x = 'type' in step ? Math.min(box.width / 2, TEXT_START_INSET) : box.width / 2
  const inTarget = { x, y: box.height / 2 }
  return { onPage: { x: box.x + inTarget.x, y: box.y + inTarget.y }, inTarget }
}

function waitForCustom<T>(work: T | Promise<T>, stepTimeout: number, name: string): Promise<T> {
  return withinTime(Promise.resolve(work), Math.max(CUSTOM_STEP_TIMEOUT_MS, stepTimeout), `${name} in the capture config`)
}

async function glidePointer({ page, pointer }: Stage, to: Point): Promise<void> {
  const startedAt = Date.now()
  for (let move = 1; move <= POINTER_GLIDE_MOVES; move += 1) {
    const progress = move / POINTER_GLIDE_MOVES
    const eased = progress * progress * (3 - 2 * progress)
    await page.mouse.move(pointer.x + (to.x - pointer.x) * eased, pointer.y + (to.y - pointer.y) * eased)
    await pause(Math.max(0, startedAt + POINTER_GLIDE_MS * progress - Date.now()))
  }
}

async function untilWritten(isWritten: () => Promise<boolean>): Promise<boolean> {
  const givesUpAt = Date.now() + TEXT_CHANGE_TIMEOUT_MS
  while (!(await isWritten())) {
    if (Date.now() > givesUpAt) return false
    await pause(TEXT_CHANGE_INTERVAL_MS)
  }
  return true
}

const hasLeftThePage = (error: unknown) => firstLine(error).includes('Execution context was destroyed')

async function prepareTyping(
  { page, stepTimeout }: Stage,
  target: Locator,
  { value, append = false }: { value: string; append?: boolean },
) {
  const answer = <T>(work: Promise<T>) => withinTime(work, stepTimeout, 'the page to answer')
  const isInsideEditor = await answer(target.evaluate(selectInsideEditor, append))
  if (!isInsideEditor) await target.press(append ? END_OF_TEXT_KEY : 'ControlOrMeta+A')
  const watcher = await answer(target.evaluateHandle(watchText, { value, startsNewLine: value.startsWith('\n') }))
  const delay = TYPING_DELAY_MS
  const timeout = stepTimeout + value.length * delay

  return {
    write: () =>
      isInsideEditor
        ? withinTime(page.keyboard.type(value, { delay }), timeout, 'the page to take the text')
        : target.pressSequentially(value, { delay, timeout }),
    assertWritten: async () => {
      if (value.trim() === '') return
      const isWritten = await untilWritten(() => answer(watcher.evaluate((watched) => watched.isWritten()))).catch((error: unknown) => {
        if (hasLeftThePage(error)) return true
        throw error
      })
      if (!isWritten) {
        throw new UsageError('the text did not change. Point "type" at a field, or at text inside an editor, that can be written in')
      }
    },
    stopWatching: () => answer(watcher.evaluate((watched) => watched.stop())).catch(() => undefined),
  }
}

async function act(
  stage: Stage,
  step: ReplayStepPlan,
  target: Locator,
  { onPage, inTarget }: { onPage: Point; inTarget: Point },
  files: ReplayFiles | null,
): Promise<ReplayAction> {
  const { page, viewport, secondsSinceStart, stepTimeout } = stage
  const placeNow = () => ({
    at: roundSeconds(secondsSinceStart()),
    x: clampFraction(onPage.x / viewport.width),
    y: clampFraction(onPage.y / viewport.height),
  })
  if ('click' in step) {
    const place = placeNow()
    await target.click({ position: inTarget })
    return { type: 'click', ...place }
  }
  if ('type' in step) {
    const isSecret = await withinTime(target.evaluate(isPasswordField), stepTimeout, 'the page to answer')
    await target.click({ position: inTarget })
    const typing = await prepareTyping(stage, target, step)
    const place = placeNow()
    await typing.write()
    const until = roundSeconds(secondsSinceStart())
    await typing.assertWritten()
    await typing.stopWatching()
    const value = isSecret ? HIDDEN_CHARACTER.repeat(step.value.length) : step.value
    return { type: 'type', ...place, until, value }
  }
  const chosen = files ?? []
  const place = placeNow()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), target.click({ position: inTarget })])
  await pause(FILE_DIALOG_MS)
  await chooser.setFiles(chosen)
  return {
    type: 'choose-files',
    ...place,
    files: chosen.map((file) => (typeof file === 'string' ? path.basename(file) : file.name)),
  }
}

async function performStep(
  stage: Stage,
  step: ReplayStepPlan,
  next: ReplayStepPlan | undefined,
  files: ReplayFiles | null,
): Promise<{ recorded: ReplayStep; pointer: Point }> {
  const { page, secondsSinceStart } = stage
  const target = targetOf(step, page).first()
  await target.waitFor({ state: 'visible' })
  const startsAt = roundSeconds(secondsSinceStart())
  await pause(LOOK_BEFORE_ACTING_MS)
  await target.click({ trial: true })
  const point = await pressPointOf(target, step)
  await withinTime(glidePointer(stage, point.onPage), stage.stepTimeout, 'the page to follow the pointer')
  const action = await act(stage, step, target, point, files)
  await waitForCustom(step.after?.(page), stage.stepTimeout, '"after"')
  await pause(!next ? SETTLE_AT_THE_END_MS : next.card === step.card ? SETTLE_ON_SAME_CARD_MS : SETTLE_BEFORE_NEXT_CARD_MS)
  const recorded = { card: step.card, title: step.title, startsAt, endsAt: roundSeconds(secondsSinceStart()), action }
  return { recorded, pointer: point.onPage }
}

export async function startScreencast(
  page: Pick<Page, 'screencast'>,
  file: string,
  size: Recording['size'],
  firstFrameTimeout = FIRST_FRAME_TIMEOUT_MS,
): Promise<() => number> {
  if (!page.screencast) throw new UsageError('featuremap record needs Playwright 1.64 or newer')
  const firstFrame = new Promise<number>((resolve, reject) => {
    page.screencast
      .start({ path: file, size, fps: FRAMES_PER_SECOND, onFrame: ({ timestamp }) => resolve(timestamp) })
      .catch(reject)
  })
  const startedAt = await withinTime(
    firstFrame,
    firstFrameTimeout,
    'the first frame of the recording. Run the command again; nothing was saved',
  )
  if (!Number.isFinite(startedAt)) throw new UsageError('featuremap record needs Playwright 1.64 or newer')
  return () => (Date.now() - startedAt) / 1000
}

async function preparePage(page: Page, { now, hide, mask }: ResolvedSettings): Promise<void> {
  await page.clock.setSystemTime(new Date(now))
  await page.addInitScript(seedRandom)
  const hidden = [...hide, ...mask]
  if (hidden.length > 0) await page.addInitScript(hideWithStyle, hidden)
}

async function openStart(page: Page, plan: RecordingPlan, stepTimeout: number): Promise<void> {
  const { settings, url, baseUrl, column, language, replay } = plan
  page.setDefaultTimeout(stepTimeout)
  await withinTime(preparePage(page, settings), stepTimeout, 'the browser to answer')
  const step = { page, context: page.context(), baseUrl, cardId: replay.steps[0]!.card, column, language }
  for (const beforeOpen of settings.beforeOpen) await waitForCustom(beforeOpen(step), stepTimeout, '"beforeOpen"')
  const response = await page.goto(url, { waitUntil: 'load' })
  if (response && response.status() >= 400) throw new UsageError(`HTTP ${response.status()} at ${url}`)
  await waitForQuietNetwork(page)
  for (const afterOpen of settings.afterOpen) await waitForCustom(afterOpen(step), stepTimeout, '"afterOpen"')
  if (settings.waitFor) await page.locator(settings.waitFor).first().waitFor({ state: 'visible' })
  await waitForFontsAndImages(page)
}

async function resolveFiles(steps: readonly ReplayStepPlan[], page: Page, stepTimeout: number): Promise<Array<ReplayFiles | null>> {
  const resolved: Array<ReplayFiles | null> = []
  for (const step of steps) {
    if (!('files' in step)) resolved.push(null)
    else resolved.push(typeof step.files === 'function' ? await waitForCustom(step.files(page), stepTimeout, '"files"') : step.files)
  }
  return resolved
}

function closeOrLeave(closing: Promise<void>): Promise<void> {
  return withinTime(closing, CLOSE_TIMEOUT_MS, 'the browser to close').catch(() => undefined)
}

async function recordPlan(browser: Browser, plan: RecordingPlan): Promise<Recording> {
  const { settings, replay } = plan
  const { viewport, size } = fitToVideo(settings)
  const stepTimeout = settings.stepTimeout ?? STEP_TIMEOUT_MS
  const folder = await mkdtemp(path.join(os.tmpdir(), 'featuremap-record-'))
  const file = path.join(folder, 'screen.webm')
  const context = await openContext(browser, { ...settings, viewport }, 'no-preference')
  try {
    const page = await context.newPage()
    await openStart(page, plan, stepTimeout)
    const files = await resolveFiles(replay.steps, page, stepTimeout)
    const center = { x: viewport.width / 2, y: viewport.height / 2 }
    await page.mouse.move(center.x, center.y)
    const secondsSinceStart = await startScreencast(page, file, size)

    const steps: ReplayStep[] = []
    let pointer: Point = center
    for (const [index, step] of replay.steps.entries()) {
      const isNewCard = index > 0 && replay.steps[index - 1]!.card !== step.card
      if (isNewCard) {
        await targetOf(step, page).first().waitFor({ state: 'visible' })
        await pause(SCREEN_CHANGE_MS)
      }
      const stage = { page, viewport, pointer, secondsSinceStart, stepTimeout }
      const performed = await performStep(stage, step, replay.steps[index + 1], files[index] ?? null).catch((error: unknown) => {
        const waitedFor = messageLines(error).find((line) => line.startsWith('- waiting for'))
        throw new UsageError(`step ${index + 1} "${step.title}": ${firstLine(error)}${waitedFor ? ` (${waitedFor.slice(2)})` : ''}`)
      })
      pointer = performed.pointer
      steps.push(performed.recorded)
    }
    await withinTime(page.screencast.stop(), SAVE_VIDEO_TIMEOUT_MS, 'the browser to finish the video')
    return { video: await readFile(file), size, steps }
  } finally {
    await closeOrLeave(context.close())
    await rm(folder, { recursive: true, force: true })
  }
}

function atFullResolution({ launchOptions, ...source }: BrowserSource, scale: number): BrowserSource {
  const args = [...(launchOptions?.args ?? []), `--force-device-scale-factor=${scale}`]
  return { ...source, launchOptions: { ...launchOptions, args } }
}

export const recordReplay: RecordReplay = async (source, plan) => {
  const browser = await launchChromium('record', atFullResolution(source, plan.settings.deviceScaleFactor))
  try {
    return await recordPlan(browser, plan)
  } catch (thrown) {
    const error = explainScreencastFailure(thrown, source.searchFrom)
    throw error instanceof UsageError ? error : new UsageError(`featuremap record: ${describeFailure(error, plan.url)}`)
  } finally {
    await closeOrLeave(browser.close())
  }
}
