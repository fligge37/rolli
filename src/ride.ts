import type { BluetoothState } from './ble'
import { intervalAt, targetAt } from './workouts.ts'
import type { Workout } from './workouts.ts'

export type Sample = { at: number; watts?: number; cadence?: number; bpm?: number }
export type Intensity = { at: number; percent: number }

export function targetWatts(workout: Workout, at: number, ftp: number, changes?: Intensity[]) {
  const { interval, end } = intervalAt(workout, at)
  const progress = 1 - (end - at) / interval.seconds
  const percent = changes?.findLast(change => change.at <= at)?.percent ?? 100
  const adjustedFtp = ftp * percent / 100
  return Math.round(targetAt(interval, progress) * adjustedFtp)
}

export function demoSample(at: number, target: number, previous?: Sample): Sample {
  const pulse = previous?.bpm ?? 86
  const desired = 72 + Math.min(110, target * 0.41)
  const movement = Math.min(2, Math.max(-2, (desired - pulse) / 18))
  return {
    at,
    watts: Math.max(0, Math.round(target + 4 * Math.sin(at / 3) - 3 * Math.cos(at * 1.7))),
    cadence: Math.round(88 + 1.5 * Math.sin(at / 8) + 1.5 * Math.sin(at)),
    bpm: Math.round(pulse + movement + 0.65 * Math.sin(at * 1.7)),
  }
}

export function sampleAt(state: BluetoothState, at: number): Sample {
  const { bike, heartRate } = state
  const now = Date.now()
  const values = bike && now - bike.at < 3000 ? bike.values : undefined
  return {
    at,
    watts: values?.watts,
    cadence: values?.cadence,
    bpm: heartRate?.status === 'live' && now - heartRate.at < 3000 ? heartRate.value : undefined,
  }
}

export function average(samples: Sample[], metric: 'watts' | 'bpm' | 'cadence', start = 0) {
  let sum = 0
  let count = 0
  for (const sample of samples) {
    const value = sample[metric]
    if (sample.at < start || value === undefined) continue
    sum += value
    count++
  }
  return count ? Math.round(sum / count) : undefined
}
