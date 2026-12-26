export type Readiness = 'easy' | 'steady' | 'hard'
export type Interval = { name: string; seconds: number; ftp: number; from?: number }
export type Workout = { name: string; intervals: Interval[] }

export const readinessOptions: { value: Readiness; label: string; detail: string }[] = [
  { value: 'easy', label: 'Müde', detail: 'Locker rollen' },
  { value: 'steady', label: 'Bereit', detail: 'Grundlage trainieren' },
  { value: 'hard', label: 'Frisch', detail: 'Intervalle fahren' },
]

export function makeWorkout(readiness: Readiness, minutes: number): Workout {
  const opening = [
    { name: 'Einrollen', seconds: minutes * 12, from: 0.4, ftp: 0.56 },
    { name: 'Aufwärmen', seconds: minutes * 6, ftp: 0.62 },
  ]
  const cooldown = { name: 'Ausrollen', seconds: minutes * 6, from: 0.55, ftp: 0.4 }

  if (readiness === 'hard') {
    const repeats = Array.from({ length: 3 }, () => [
      { name: 'Tempo', seconds: minutes * 9, ftp: 0.9 },
      { name: 'Erholung', seconds: minutes * 3, ftp: 0.44 },
    ]).flat()
    return { name: 'Tempo 3 × ' + (minutes * 9 / 60).toLocaleString('de-DE') + ' Min.', intervals: [...opening, ...repeats, cooldown] }
  }

  const easy = readiness === 'easy'
  return {
    name: easy ? 'Lockere Runde' : 'Grundlage mit Rhythmus',
    intervals: [
      ...opening,
      { name: easy ? 'Locker rollen' : 'Grundlage', seconds: minutes * 12, ftp: easy ? 0.53 : 0.72 },
      { name: 'Erholung', seconds: minutes * 6, ftp: 0.51 },
      { name: easy ? 'Locker rollen' : 'Grundlage', seconds: minutes * 18, ftp: easy ? 0.56 : 0.76 },
      cooldown,
    ],
  }
}

export type Ride = { workout: Workout; date: string; watts?: number; seconds?: number; demo?: boolean }

export const previousWorkouts: Ride[] = [
  { workout: makeWorkout('hard', 40), date: '10. Dez.', watts: 181 },
  { workout: makeWorkout('steady', 60), date: '8. Dez.', watts: 156 },
  { workout: makeWorkout('easy', 30), date: '5. Dez.', watts: 128 },
]

export function workoutDuration(workout: Workout) {
  return workout.intervals.reduce((seconds, interval) => seconds + interval.seconds, 0)
}

export function intervalAt(workout: Workout, elapsed: number) {
  let end = 0
  for (const [index, interval] of workout.intervals.entries()) {
    end += interval.seconds
    if (elapsed < end || index === workout.intervals.length - 1) {
      return { interval, index, end }
    }
  }
  throw new Error('Das Workout braucht mindestens ein Intervall.')
}

export function formatTime(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function targetAt(interval: Interval, progress: number) {
  const start = interval.from ?? interval.ftp
  return start + (interval.ftp - start) * progress
}

export function powerZone(fraction: number) {
  if (fraction <= 0.55) return 1
  if (fraction <= 0.75) return 2
  if (fraction <= 0.9) return 3
  if (fraction <= 1.05) return 4
  if (fraction <= 1.2) return 5
  return 6
}

export const zoneColors = ['', '#8e8e95', '#0679ee', '#01d719', '#f88f00', '#ff383c', '#9c22c1']

export function intervalLabel(interval: Interval, ftp: number) {
  const start = interval.from === undefined ? '' : Math.round(interval.from * ftp) + '–'
  return start + Math.round(interval.ftp * ftp)
}
