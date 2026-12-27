import { useEffect, useRef, useState } from 'react'
import { durationOptions, makeWorkout, readinessOptions, intervalLabel, type Readiness, type Workout } from '../workouts'
import { getWorkoutSuggestions, manageDeviceKey, usesDeviceKey } from '../workoutSuggestions'
import type { WorkoutSuggestion } from '../suggestionPlan'
import type { PowerRange } from '../ble/protocol'
import { Icon } from './icons'
import { WorkoutProfile } from './WorkoutProfile'

type Props = { ftp: number; range?: PowerRange; onBack: () => void; onWorkout: (workout: Workout) => void }

export function WorkoutSelector({ ftp, range, onBack, onWorkout }: Props) {
  const [readiness, setReadiness] = useState<Readiness>('steady')
  const [minutes, setMinutes] = useState(45)
  const [goal, setGoal] = useState('')
  const [suggestions, setSuggestions] = useState<WorkoutSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [keyStatus, setKeyStatus] = useState('')
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => pending.current?.abort(), [])

  function reset() {
    pending.current?.abort()
    setKeyStatus('')
    setLoading(false)
    setError('')
    setSuggestions([])
  }

  async function editKey() {
    setError('')
    setKeyStatus('')
    try {
      setKeyStatus(await manageDeviceKey())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Schlüsselbund nicht verfügbar.')
    }
  }

  async function generate() {
    setKeyStatus('')
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setError('')
    try {
      const plans = await getWorkoutSuggestions({ readiness, minutes, goal, ftp, range }, controller.signal)
      if (!controller.signal.aborted) setSuggestions(plans)
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Vorschläge nicht verfügbar.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  const previews = suggestions.length ? suggestions : [{ workout: makeWorkout(readiness, minutes), reason: '' }]

  return (
    <div className="mx-auto max-w-lg space-y-2.5">
      <header className="relative flex min-h-11 items-center justify-center">
        <button aria-label="Zurück" className="absolute left-0 grid size-11 place-items-center rounded-full bg-panel" onClick={onBack}>
          <Icon name="back" />
        </button>
        <h1 className="font-bold">Workout erstellen</h1>
      </header>
      <section className="panel" aria-labelledby="readiness">
        <h2 id="readiness" className="mb-4 text-muted">Tagesform</h2>
        <div className="grid grid-cols-3 gap-2">
          {readinessOptions.map(option => (
            <button key={option.value} className="choice" aria-pressed={option.value === readiness}
              onClick={() => {
                if (option.value !== readiness) reset()
                setReadiness(option.value)
              }}>{option.label}</button>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">{readinessOptions.find(option => option.value === readiness)?.detail}</p>
      </section>
      <section className="panel" aria-labelledby="duration">
        <h2 id="duration" className="mb-4 text-muted">Dauer</h2>
        <div className="grid grid-cols-5 gap-2 max-[375px]:gap-1">
          {durationOptions.map(option => (
            <button key={option} className="choice text-sm max-[375px]:text-xs" aria-pressed={minutes === option}
              onClick={() => {
                if (option !== minutes) reset()
                setMinutes(option)
              }}>{option} Min.</button>
          ))}
        </div>
      </section>
      <section className="panel">
        <label className="block text-muted">
          Trainingsziel (optional)
          <input value={goal} maxLength={300} placeholder="z. B. längere Anstiege fahren"
            className="mt-2 block min-h-11 w-full rounded-xs bg-white/5 px-3 text-white"
            onChange={event => {
              reset()
              setGoal(event.target.value)
            }} />
        </label>
        <p className="my-3 text-sm text-muted">Für KI-Vorschläge gehen Tagesform, Dauer und Ziel an OpenAI.</p>
        <button className="action min-h-11 w-full" disabled={loading} onClick={generate}>
          {loading ? 'Vorschläge werden erstellt …' : suggestions.length ? '3 neue Vorschläge erstellen' : '3 KI-Vorschläge erstellen'}
        </button>
        {usesDeviceKey && (
          <button className="mt-1 min-h-11 w-full text-sm text-purple-300" disabled={loading} onClick={editKey}>
            API-Schlüssel verwalten
          </button>
        )}
        {keyStatus && <p role="status" className="text-sm text-muted">{keyStatus}</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
      </section>
      <h2 className="text-center text-muted" aria-live="polite">
        {suggestions.length ? '3 Workout-Vorschläge' : 'Lokales Workout'}
      </h2>
      {previews.map(({ workout, reason }) => {
        const peak = Math.max(...workout.intervals.map(interval => interval.ftp))
        return (
          <section key={workout.name} className="panel">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold wrap-anywhere">{workout.name}</h3>
              <span className="shrink-0 text-sm text-muted">FTP {ftp} W</span>
            </div>
            {reason && <p className="mt-2 text-sm leading-snug wrap-anywhere">{reason}</p>}
            <WorkoutProfile workout={workout} className="my-4 h-24 w-full rounded-xs bg-black" />
            <p className="text-sm text-muted">{minutes} min · {workout.intervals.length} Intervalle · max. {Math.round(peak * ftp)} W</p>
            <p className="mt-1 text-sm text-muted">Einrollen mit {intervalLabel(workout.intervals[0], ftp)} W</p>
            <button className="action mt-5 min-h-11 w-full" aria-label={workout.name + ' öffnen'}
              onClick={() => onWorkout(workout)}>Workout öffnen</button>
          </section>
        )
      })}
      {suggestions.length > 0 && (
        <button className="choice min-h-11 w-full" onClick={reset}>Lokales Workout anzeigen</button>
      )}
    </div>
  )
}
