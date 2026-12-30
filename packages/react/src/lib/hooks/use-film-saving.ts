import { useCallback, useEffect, useRef, useState } from 'react'
import type { ViewerTextKey } from '../../model/viewer-text'
import { saveFile } from '../deliver'
import type { FilmLook } from '../film/painter'
import { estimateGifBytes, saveGif } from '../film/save-gif'
import { canSaveMp4, saveMp4 } from '../film/save-mp4'

export type FilmFormat = 'gif' | 'mp4'

const SAVE: Record<FilmFormat, typeof saveGif> = { gif: saveGif, mp4: saveMp4 }
const FAILED: Record<FilmFormat, ViewerTextKey> = { gif: 'exportFailed', mp4: 'videoFailed' }
const ESTIMATE_DELAY_MS = 500

export interface FilmSaving {
  current: { format: FilmFormat; percent: number } | null
  message: ViewerTextKey | null
  save: (format: FilmFormat) => void
  cancel: () => void
}

export function useFilmSaving(look: FilmLook | null, fileName: string): FilmSaving {
  const [current, setCurrent] = useState<FilmSaving['current']>(null)
  const [message, setMessage] = useState<ViewerTextKey | null>(null)
  const running = useRef<AbortController | null>(null)

  const cancel = useCallback(() => running.current?.abort(), [])
  useEffect(() => cancel, [cancel])

  const save = async (format: FilmFormat) => {
    if (!look || running.current) return
    const stop = new AbortController()
    running.current = stop
    setMessage(null)
    setCurrent({ format, percent: 0 })
    const onProgress = (share: number) => {
      const percent = Math.floor(share * 100)
      setCurrent((known) => (known?.percent === percent ? known : { format, percent }))
    }
    try {
      saveFile(await SAVE[format](look, { signal: stop.signal, onProgress }), `${fileName}.${format}`)
      setMessage('savedToDownloads')
    } catch {
      setMessage(stop.signal.aborted ? 'savingCancelled' : FAILED[format])
    } finally {
      running.current = null
      setCurrent(null)
    }
  }

  return { current, message, save: (format) => void save(format), cancel }
}

export function useGifSize(look: FilmLook | null): number | null {
  const [estimate, setEstimate] = useState<{ look: FilmLook; bytes: number } | null>(null)
  useEffect(() => {
    if (!look || look.film.scenes.length === 0) return
    const stop = new AbortController()
    const timer = setTimeout(() => {
      estimateGifBytes(look, stop.signal).then(
        (bytes) => setEstimate({ look, bytes }),
        () => setEstimate(null),
      )
    }, ESTIMATE_DELAY_MS)
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [look])
  return estimate?.look === look ? estimate.bytes : null
}

export function useCanSaveVideo(look: FilmLook | null): boolean | null {
  const [canSave, setCanSave] = useState<boolean | null>(null)
  const width = look?.film.width
  const height = look?.film.height
  useEffect(() => {
    if (!width || !height) return
    let isStale = false
    void canSaveMp4({ width, height }).then((can) => {
      if (!isStale) setCanSave(can)
    })
    return () => {
      isStale = true
    }
  }, [width, height])
  return canSave
}
