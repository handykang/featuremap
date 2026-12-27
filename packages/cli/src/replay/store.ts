import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { REPLAYS_DIR_NAME, type Replay, type ResolvedTarget } from '@featuremap/schema'
import { withMapLock } from '../capture/map-lock.js'
import { stringifyLike, writeAtomically } from '../capture/store.js'
import type { RecordingPlan } from './plan.js'
import type { Recording } from './recorder.js'

export async function saveRecording(
  { kind, root, entry }: ResolvedTarget,
  { id, replay: { title } }: RecordingPlan,
  { video, size, steps }: Recording,
  recordedAt: string,
): Promise<Replay> {
  const replay: Replay = { id, title, video: `${REPLAYS_DIR_NAME}/${id}.webm`, size, recordedAt, steps }
  await writeAtomically(path.join(root, replay.video), video)
  if (kind === 'directory') {
    await writeAtomically(path.join(root, REPLAYS_DIR_NAME, `${id}.json`), `${JSON.stringify(replay, null, 2)}\n`)
    return replay
  }
  await withMapLock(entry, async () => {
    const original = await readFile(entry, 'utf8')
    const document = JSON.parse(original) as { replays?: Replay[] }
    const others = (document.replays ?? []).filter((existing) => existing.id !== id)
    await writeAtomically(entry, stringifyLike(original, { ...document, replays: [...others, replay] }))
  })
  return replay
}
