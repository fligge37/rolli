import type { Sample } from './ride.ts'

export type RecordedSample = Sample & { second: number }
export type Period = { start: number; end: number }

// FIT timestamps use wall time. The chart's "at" jumps on skip and freezes on pause.
export class Recording {
  readonly periods: Period[] = []
  startedAt?: number
  private origin = 0
  private activeSince?: number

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

  pause(last?: RecordedSample) {
    if (this.activeSince === undefined) return
    const start = this.activeSince
    this.activeSince = undefined
    if (!last || last.second < start) return
    const end = Math.max(last.second + 1, this.second())
    const prior = this.periods.at(-1)
    if (prior && prior.end >= start) prior.end = end
    else this.periods.push({ start, end })
  }
}
