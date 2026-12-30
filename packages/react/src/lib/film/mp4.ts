import type { Size } from '../../model/minimap'

export interface VideoSample {
  data: Uint8Array
  timestamp: number
  isKey: boolean
}

export interface Mp4Input extends Size {
  codec: Uint8Array
  samples: readonly VideoSample[]
  framesPerSecond: number
}

const FRAME_TICKS = 1000
const MOVIE_TIMESCALE = 1000
const NOT_TRANSFORMED = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]

type Content = Uint8Array | number[]

const uint32 = (...values: number[]) =>
  values.flatMap((value) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff])
const uint16 = (...values: number[]) => values.flatMap((value) => [(value >> 8) & 0xff, value & 0xff])
const ascii = (text: string) => [...text].map((character) => character.charCodeAt(0))

function box(type: string, ...contents: Content[]): Uint8Array {
  const size = contents.reduce((sum, content) => sum + content.length, 8)
  const bytes = new Uint8Array(size)
  bytes.set([...uint32(size), ...ascii(type)])
  let at = 8
  for (const content of contents) {
    bytes.set(content, at)
    at += content.length
  }
  return bytes
}

const plainBox = (type: string, ...contents: Content[]) => box(type, uint32(0), ...contents)

interface Run {
  count: number
  value: number
}

function toRuns(values: readonly number[]): Run[] {
  const runs: Run[] = []
  for (const value of values) {
    const last = runs.at(-1)
    if (last?.value === value) last.count += 1
    else runs.push({ count: 1, value })
  }
  return runs
}

const runTable = (type: string, runs: readonly Run[]) =>
  plainBox(type, uint32(runs.length), uint32(...runs.flatMap(({ count, value }) => [count, value])))

function displayDelays({ samples, framesPerSecond }: Mp4Input): number[] {
  const leads = samples.map(({ timestamp }, index) => Math.round((timestamp * framesPerSecond) / 1e6) - index)
  const longestLead = Math.max(0, ...leads.map((lead) => -lead))
  return leads.map((lead) => (lead + longestLead) * FRAME_TICKS)
}

function describePicture({ width, height, codec }: Mp4Input): Uint8Array {
  return plainBox(
    'stsd',
    uint32(1),
    box(
      'avc1',
      [0, 0, 0, 0, 0, 0, 0, 1],
      uint32(0, 0, 0, 0),
      uint16(width, height),
      uint32(0x480000, 0x480000, 0),
      uint16(1),
      new Uint8Array(32),
      uint16(24, 0xffff),
      box('avcC', codec),
    ),
  )
}

function sampleTable(input: Mp4Input, dataStart: number): Uint8Array {
  const { samples } = input
  const delays = displayDelays(input)
  const isReordered = delays.some((delay) => delay !== 0)
  const keys = samples.flatMap(({ isKey }, index) => (isKey ? index + 1 : []))
  return box(
    'stbl',
    describePicture(input),
    runTable('stts', [{ count: samples.length, value: FRAME_TICKS }]),
    ...(isReordered ? [runTable('ctts', toRuns(delays))] : []),
    plainBox('stss', uint32(keys.length, ...keys)),
    plainBox('stsc', uint32(1, 1, samples.length, 1)),
    plainBox('stsz', uint32(0, samples.length), uint32(...samples.map(({ data }) => data.length))),
    plainBox('stco', uint32(1, dataStart)),
  )
}

function movie(input: Mp4Input, dataStart: number): Uint8Array {
  const { samples, framesPerSecond, width, height } = input
  const duration = Math.round((samples.length / framesPerSecond) * MOVIE_TIMESCALE)
  const mediaStart = displayDelays(input)[0] ?? 0
  return box(
    'moov',
    plainBox('mvhd', uint32(0, 0, MOVIE_TIMESCALE, duration, 0x10000), uint16(0x100, 0), uint32(0, 0, ...NOT_TRANSFORMED, 0, 0, 0, 0, 0, 0, 2)),
    box(
      'trak',
      box('tkhd', uint32(3, 0, 0, 1, 0, duration, 0, 0, 0, 0, ...NOT_TRANSFORMED, width * 0x10000, height * 0x10000)),
      box('edts', plainBox('elst', uint32(1, duration, mediaStart, 0x10000))),
      box(
        'mdia',
        plainBox('mdhd', uint32(0, 0, framesPerSecond * FRAME_TICKS, samples.length * FRAME_TICKS), uint16(0x55c4, 0)),
        plainBox('hdlr', uint32(0), ascii('vide'), uint32(0, 0, 0), ascii('Video'), [0]),
        box(
          'minf',
          box('vmhd', uint32(1, 0, 0)),
          box('dinf', plainBox('dref', uint32(1), box('url ', uint32(1)))),
          sampleTable(input, dataStart),
        ),
      ),
    ),
  )
}

export function writeMp4(input: Mp4Input): Blob {
  const { samples } = input
  const fileType = box('ftyp', ascii('isom'), uint32(0x200), ascii('isomiso2avc1mp41'))
  const dataStart = fileType.length + movie(input, 0).length + 8
  const dataSize = samples.reduce((sum, { data }) => sum + data.length, 8)
  return new Blob([fileType, movie(input, dataStart), Uint8Array.from([...uint32(dataSize), ...ascii('mdat')]), ...samples.map(({ data }) => data)] as BlobPart[], {
    type: 'video/mp4',
  })
}
