export interface LineRun {
  net: string
  low: number
  high: number
  order: number
}

export interface TrackPlan {
  count: number
  indexOf: (net: string) => number
}

const RUN_CLEARANCE = 16

export class RunCollector {
  readonly #runsByChannel = new Map<string, Map<string, LineRun>>()

  add(channel: string, run: LineRun): void {
    const runs = this.#runsByChannel.get(channel) ?? new Map<string, LineRun>()
    this.#runsByChannel.set(channel, runs)
    const known = runs.get(run.net)
    runs.set(
      run.net,
      known ? { ...known, low: Math.min(known.low, run.low), high: Math.max(known.high, run.high) } : run,
    )
  }

  plan(channel: string): TrackPlan {
    return assignTracks([...(this.#runsByChannel.get(channel)?.values() ?? [])])
  }
}

function areTooClose(a: LineRun, b: LineRun): boolean {
  return a.low < b.high + RUN_CLEARANCE && b.low < a.high + RUN_CLEARANCE
}

export function assignTracks(runs: readonly LineRun[]): TrackPlan {
  const tracks: LineRun[][] = []
  const indexByNet = new Map<string, number>()
  for (const run of [...runs].sort((a, b) => a.order - b.order)) {
    const free = tracks.findIndex((track) => !track.some((other) => areTooClose(run, other)))
    const index = free === -1 ? tracks.length : free
    tracks[index] = [...(tracks[index] ?? []), run]
    indexByNet.set(run.net, index)
  }
  return { count: tracks.length, indexOf: (net) => indexByNet.get(net) ?? 0 }
}
