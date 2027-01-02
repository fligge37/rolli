import { average, type Sample } from './ride.ts'
import { advanceRide, type RideMetrics } from './rideMetrics.ts'

export type RecordedSample = Sample & { second: number; metrics?: RideMetrics }
export type Period = { start: number; end: number }
export type RecordedRide = { startedAt: number; periods: Period[]; samples: RecordedSample[] }

export function activeSeconds(periods: Period[]) {
  return periods.reduce((time, p) => time + p.end - p.start, 0)
}

export function recordSample(sample: Sample, second: number, weightKg: number, previous?: RecordedSample): RecordedSample {
  const continuous = previous?.second === second - 1
  const metrics = advanceRide(previous?.metrics, sample.watts, weightKg, continuous)
  return { ...sample, second, metrics }
}

export function threeSecondAverages(samples: RecordedSample[]): Sample[] {
  let start = 0
  return samples.map((current, index) => {
    // Use real time even when the workout skips ahead or pauses.
    while (current.second - samples[start].second >= 3) start++
    const recent = samples.slice(start, index + 1)
    return {
      at: current.at,
      watts: current.watts === undefined ? undefined : average(recent, 'watts'),
      bpm: current.bpm === undefined ? undefined : average(recent, 'bpm'),
      cadence: current.cadence === undefined ? undefined : average(recent, 'cadence'),
    }
  })
}

// FIT timestamps use wall time. The chart's "at" jumps on skip and freezes on pause.
export class Recording {
  readonly periods: Period[] = []
  startedAt?: number
  private origin = 0
  private activeSince?: number

  constructor(saved?: RecordedRide) {
    if (!saved) return
    this.startedAt = saved.startedAt
    this.periods = saved.periods.map(period => ({ ...period }))
    // performance.now() starts over on reload. Count the interruption as a pause.
    const elapsed = Math.max(Date.now() - saved.startedAt, (this.periods.at(-1)?.end ?? 0) * 1000)
    this.origin = performance.now() - elapsed
  }

  start() {
    if (this.activeSince !== undefined) return
    if (this.startedAt === undefined) {
      this.startedAt = Date.now()
      this.origin = performance.now()
    }
    this.activeSince = this.second()
  }

  second() {
    return Math.floor((performance.now() - this.origin) / 1000)
  }

  private closePeriod(periods: Period[], last?: RecordedSample) {
    const start = this.activeSince
    if (start === undefined || !last || last.second < start) return
    const end = Math.max(last.second + 1, this.second())
    const prior = periods.at(-1)
    if (prior && prior.end >= start) prior.end = end
    else periods.push({ start, end })
  }

  pause(last?: RecordedSample) {
    this.closePeriod(this.periods, last)
    this.activeSince = undefined
  }

  snapshot(samples: RecordedSample[]): RecordedRide | undefined {
    if (this.startedAt === undefined || !samples.length) return
    const periods = this.periods.map(period => ({ ...period }))
    this.closePeriod(periods, samples.at(-1))
    return { startedAt: this.startedAt, periods, samples }
  }
}
