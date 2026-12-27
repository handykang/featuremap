import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { HomeContent } from './content'
import type { Language, Theme } from './entry'
import { mediaUrl } from './media'
import { PHONE_WIDTH, ThemedPicture } from './ThemedPicture'
import { useMediaQuery } from './use-media-query'

interface ReplayVideoProps {
  language: Language
  theme: Theme
  text: HomeContent['replayVideo']
}

type Wish = 'automatic' | 'play' | 'pause'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const REDUCED_DATA = '(prefers-reduced-data: reduce)'

function usePageLoaded(): boolean {
  const [isLoaded, setIsLoaded] = useState(false)
  useEffect(() => {
    const finish = () => setIsLoaded(true)
    if (document.readyState === 'complete') {
      finish()
      return
    }
    window.addEventListener('load', finish, { once: true })
    return () => window.removeEventListener('load', finish)
  }, [])
  return isLoaded
}

function start(video: HTMLVideoElement, source: string, resumeAt: number): void {
  if (video.getAttribute('src') !== source || video.error) {
    video.src = source
    video.currentTime = resumeAt
  }
  video.play().catch(() => undefined)
}

export function ReplayVideo({ language, theme, text }: ReplayVideoProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const resumeAtRef = useRef(0)
  const [wish, setWish] = useState<Wish>('automatic')
  const [isInView, setIsInView] = useState(false)
  const [shownSource, setShownSource] = useState<string | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const isLoaded = usePageLoaded()
  const isPhone = useMediaQuery(PHONE_WIDTH)
  const prefersStill = useMediaQuery(REDUCED_MOTION)
  const prefersLessData = useMediaQuery(REDUCED_DATA)

  const isWanted = wish === 'play' || (wish === 'automatic' && !prefersStill && !prefersLessData)
  const shouldPlay = isLoaded && isWanted && isInView
  const source = mediaUrl(`replay-${language}-${theme}-${isPhone ? 'tall' : 'wide'}.mp4`)

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const observer = new IntersectionObserver(([entry]) => setIsInView(entry?.isIntersecting ?? false), { threshold: 0.2 })
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (shouldPlay) start(video, source, resumeAtRef.current)
    else video.pause()
  }, [shouldPlay, source])

  const togglePlayback = () => {
    const video = videoRef.current
    if (!video) return
    setWish(isPlaying ? 'pause' : 'play')
    if (isPlaying) video.pause()
    else start(video, source, resumeAtRef.current)
  }

  const Icon = isPlaying ? Pause : Play

  return (
    <figure>
      <div ref={frameRef} className="screen-frame relative">
        <ThemedPicture
          name={`replay-${language}`}
          alt={text.alt}
          size={{ width: 1440, height: 900 }}
          phoneSize={{ width: 1080, height: 1350 }}
        />
        <video
          ref={videoRef}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
          onPlaying={() => {
            setIsPlaying(true)
            setShownSource(source)
          }}
          onPause={() => setIsPlaying(false)}
          onEmptied={() => setIsPlaying(false)}
          onError={() => setIsPlaying(false)}
          onTimeUpdate={(event) => {
            resumeAtRef.current = event.currentTarget.currentTime
          }}
          className={`absolute inset-0 size-full object-cover ${shownSource === source ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
      <figcaption className="mt-4 flex items-center justify-between gap-4 text-sm text-muted-foreground">
        <span>{text.caption}</span>
        <button type="button" onClick={togglePlayback} className="quiet-button shrink-0">
          <Icon aria-hidden="true" className="size-3.5 fill-current" strokeWidth={0} />
          {isPlaying ? text.pause : text.play}
        </button>
      </figcaption>
    </figure>
  )
}
