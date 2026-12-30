import { describe, expect, it } from 'vitest'
import { writeMp4, type VideoSample } from '../src/lib/film/mp4'

const PARENTS = new Set(['moov', 'trak', 'edts', 'mdia', 'minf', 'dinf', 'stbl'])

interface Box {
  start: number
  bytes: DataView
}

function readBoxes(file: ArrayBuffer, start = 0, end = file.byteLength, found = new Map<string, Box>()): Map<string, Box> {
  const view = new DataView(file)
  let at = start
  while (at < end) {
    const size = view.getUint32(at)
    const type = String.fromCharCode(...new Uint8Array(file, at + 4, 4))
    found.set(type, { start: at + 8, bytes: new DataView(file, at + 8, size - 8) })
    if (PARENTS.has(type)) readBoxes(file, at + 8, at + size, found)
    at += size
  }
  if (at !== end) throw new Error('The boxes do not fill the file')
  return found
}

const sample = (index: number, frame = index): VideoSample => ({ data: new Uint8Array(index + 3).fill(index + 1), timestamp: Math.round((frame * 1e6) / 30), isKey: index === 0 })

async function write(samples: VideoSample[]) {
  const blob = writeMp4({ width: 1600, height: 1120, codec: Uint8Array.from([1, 100, 0, 40]), samples, framesPerSecond: 30 })
  const file = await blob.arrayBuffer()
  return { blob, file, boxes: readBoxes(file) }
}

describe('writeMp4', () => {
  it('puts the index first and points it at the pictures', async () => {
    const { blob, file, boxes } = await write([sample(0), sample(1), sample(2)])

    const dataStart = boxes.get('stco')!.bytes.getUint32(8)
    expect(blob.type).toBe('video/mp4')
    expect([...boxes.keys()].filter((type) => ['ftyp', 'moov', 'mdat'].includes(type))).toEqual(['ftyp', 'moov', 'mdat'])
    expect(dataStart).toBe(boxes.get('mdat')!.start)
    expect([...new Uint8Array(file, dataStart)]).toEqual([1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3])
  })

  it('says how long and how big the video is', async () => {
    const { boxes } = await write(Array.from({ length: 60 }, (_, index) => sample(index)))

    const header = boxes.get('mvhd')!.bytes
    const track = boxes.get('tkhd')!.bytes
    expect(header.getUint32(16) / header.getUint32(12)).toBe(2)
    expect([track.getUint32(76) / 65536, track.getUint32(80) / 65536]).toEqual([1600, 1120])
    expect(boxes.has('ctts')).toBe(false)
  })

  it('keeps the order on screen when the encoder stores frames in another order', async () => {
    const { boxes } = await write([sample(0, 0), sample(1, 2), sample(2, 1), sample(3, 3)])

    const delays = boxes.get('ctts')!.bytes
    const runs = Array.from({ length: delays.getUint32(4) }, (_, run) => [delays.getUint32(8 + run * 8), delays.getUint32(12 + run * 8)])
    expect(runs).toEqual([[1, 1000], [1, 2000], [1, 0], [1, 1000]])
    expect(boxes.get('elst')!.bytes.getUint32(12)).toBe(1000)
  })
})
