import { average, type Intensity, type Sample } from './ride.ts'
import { activeSeconds, type RecordedSample, type Recording } from './recording.ts'
import { calories } from './rideMetrics.ts'
import { intervalAt, rememberPlan, type Workout } from './workouts.ts'

export type RideSummary = {
  startedAt: number
  seconds: number
  elapsed: number
  demo: boolean
  ftp: number
  changes: Intensity[]
  watts?: number
  peakWatts?: number
  bpm?: number
  cadence?: number
  distance?: number
  kcal?: number
  intervals: number
}

export type HistoryEntry = { workout: Workout; ride?: RideSummary }
export type FinishedRide = { workout: Workout; ride: RideSummary; chart: Sample[] }

export function summarizeRide(workout: Workout, recording: Recording, samples: RecordedSample[],
  ftp: number, changes: Intensity[], demo: boolean): RideSummary | undefined {
  const last = samples.at(-1)
  if (!last || recording.startedAt === undefined) return
  const metrics = last.metrics
  const watts = average(samples, 'watts')
  return {
    startedAt: recording.startedAt, seconds: activeSeconds(recording.periods),
    elapsed: last.at + 1, demo, ftp, changes, watts,
    peakWatts: watts === undefined ? undefined : Math.max(...samples.map(s => s.watts ?? 0)),
    bpm: average(samples, 'bpm'), cadence: average(samples, 'cadence'),
    distance: metrics?.distance, kcal: metrics && calories(metrics),
    intervals: new Set(samples.map(s => intervalAt(workout, s.at).index)).size,
  }
}

export function rideDate(ride: RideSummary) {
  return new Date(ride.startedAt).toLocaleString('de-DE', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

const historyKey = 'rolli.rides'

export function loadHistory(storage: Storage): HistoryEntry[] {
  try {
    const saved = storage.getItem(historyKey)
    if (saved) {
      const entries = JSON.parse(saved)
      if (Array.isArray(entries)) return entries.filter(entry => entry?.workout?.intervals?.length)
    }
    const plans = storage.getItem('rolli.plans')
    const legacy: Workout[] = plans ? JSON.parse(plans) : JSON.parse(storage.getItem('rolli.history') ?? '[]')
      .map((entry: HistoryEntry) => entry.workout)
    return legacy.reduceRight<Workout[]>(rememberPlan, []).map(workout => ({ workout }))
  } catch {
    return []
  }
}

export function addRide(history: HistoryEntry[], { workout, ride }: FinishedRide): HistoryEntry[] {
  // Replace only legacy plan placeholders. Each recorded attempt has its own results.
  const key = JSON.stringify(workout)
  return [{ workout, ride }, ...history.filter(item => item.ride || JSON.stringify(item.workout) !== key)].slice(0, 30)
}

// Keep the large chart series out of localStorage and load only the selected ride.
function openCharts(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rolli.charts', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('charts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveHistory(history: HistoryEntry[], finished: FinishedRide) {
  localStorage.setItem(historyKey, JSON.stringify(history))
  const db = await openCharts()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('charts', 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
      const store = transaction.objectStore('charts')
      store.put(finished.chart, finished.ride.startedAt)
      const keys = store.getAllKeys()
      keys.onsuccess = () => {
        for (const key of keys.result) {
          if (!history.some(entry => entry.ride?.startedAt === key)) store.delete(key)
        }
      }
    })
  } finally {
    db.close()
  }
}

export async function loadChart(startedAt: number) {
  const db = await openCharts()
  try {
    return await new Promise<Sample[] | undefined>((resolve, reject) => {
      const request = db.transaction('charts').objectStore('charts').get(startedAt)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}
