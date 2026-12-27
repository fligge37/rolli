import { durationOptions, readinessOptions, type Readiness, type Workout, type Interval } from './workouts.ts'

export type SuggestionRequest = { readiness: Readiness; minutes: number; goal?: string }
export type WorkoutSuggestion = { workout: Workout; reason: string }

export const suggestionCount = 3
export const mainBlocks = 14
export const minPercent = 40
export const maxPercent = { easy: 62, steady: 80, hard: 100 }

export function parseRequest(value: unknown): SuggestionRequest {
  if (value && typeof value === 'object') {
    const { readiness, minutes, goal } = value as Partial<SuggestionRequest>
    const option = readinessOptions.find(item => item.value === readiness)
    if (option && typeof minutes === 'number' && durationOptions.includes(minutes) &&
      (goal === undefined || (typeof goal === 'string' && goal.length <= 300))) {
      return { readiness: option.value, minutes, goal: goal?.trim() || undefined }
    }
  }
  throw new Error('Prüfe Tagesform, Dauer und Trainingsziel (max. 300 Zeichen).')
}

function label(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) {
    throw new Error('Name oder Begründung des Workouts ist ungültig.')
  }
  return value.trim()
}

type Plan = { name: string; reason: string; ftpPercent: number[] }

export function parsePlans(value: unknown, readiness: Readiness): Plan[] {
  const invalid = new Error('Keine drei unterschiedlichen, gültigen Vorschläge erhalten.')
  if (!Array.isArray(value) || value.length !== suggestionCount) throw invalid
  const profiles = new Set<string>()
  const titles = new Set<string>()
  return value.map(item => {
    if (!item || typeof item !== 'object') throw invalid
    const name = label(item.name, 60)
    const reason = label(item.reason, 300)
    const profile = item.ftpPercent
    if (!Array.isArray(profile) || profile.length !== mainBlocks ||
      !profile.every(p => Number.isInteger(p) && p >= minPercent && p <= maxPercent[readiness])) {
      throw invalid
    }
    const key = profile.join(',')
    const title = name.toLowerCase()
    if (profiles.has(key) || titles.has(title)) throw invalid
    profiles.add(key)
    titles.add(title)
    return { name, reason, ftpPercent: profile }
  })
}

// Ein Block dauert 5 % der Gesamtzeit. Gleiche aufeinanderfolgende Ziele bilden ein Intervall.
export function toSuggestion(plan: Plan, minutes: number): WorkoutSuggestion {
  const seconds = minutes * 3
  const intervals: Interval[] = []
  for (const percent of plan.ftpPercent) {
    const ftp = percent / 100
    const last = intervals.at(-1)
    if (last?.ftp === ftp) {
      last.seconds += seconds
    } else {
      const name = percent <= 55 ? 'Locker' : percent <= 75 ? 'Grundlage' : percent <= 90 ? 'Tempo' : 'Schwelle'
      intervals.push({ name, seconds, ftp })
    }
  }
  intervals.unshift({ name: 'Einrollen', seconds: 4 * seconds, from: 0.4, ftp: 0.56 })
  intervals.push({ name: 'Ausrollen', seconds: 2 * seconds, from: 0.55, ftp: 0.4 })
  return { workout: { name: plan.name, intervals }, reason: plan.reason }
}
