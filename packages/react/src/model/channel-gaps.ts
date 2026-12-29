export const TRACK_GAP = 14
export const ARROW_LENGTH = 10
export const LABEL_MARGIN = 4

export interface ChannelGap {
  size: number
  trackStart: number
  trackEnd: number
  arrowLength: number
  trackAt: (index: number) => number
}

export interface ChannelNeeds {
  minSize: number
  trackCount: number
  before: number
  after: number
  arrowLength: number
}

export function openChannel({ minSize, trackCount, before, after, arrowLength }: ChannelNeeds): ChannelGap {
  const span = Math.max(0, trackCount - 1) * TRACK_GAP
  const needed = before + span + after
  const size = Math.max(minSize, needed)
  const firstTrack = before + (size - needed) / 2
  return {
    size,
    trackStart: trackCount > 0 ? firstTrack : size,
    trackEnd: trackCount > 0 ? firstTrack + span : 0,
    arrowLength,
    trackAt: (index) => firstTrack + index * TRACK_GAP,
  }
}

export function labelRoom(labelLength: number, arrowLength: number, laneCount = 1): number {
  return laneCount * (labelLength + LABEL_MARGIN) + LABEL_MARGIN + arrowLength
}

export function labelCenterBefore(gap: ChannelGap, lane = 0, laneCount = 1): number {
  const start = gap.trackEnd + LABEL_MARGIN
  const end = gap.size - gap.arrowLength
  return start + ((end - start) * (lane + 0.5)) / laneCount
}

export function labelCenterAfter(gap: ChannelGap, lane = 0, laneCount = 1): number {
  const start = gap.arrowLength
  const end = gap.trackStart - LABEL_MARGIN
  return start + ((end - start) * (lane + 0.5)) / laneCount
}
