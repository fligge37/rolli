import { useState } from 'react'
import { makeWorkout, readinessOptions, intervalLabel } from '../workouts'
import type { Readiness, Workout } from '../workouts'
import { Icon } from './icons'
import { WorkoutProfile } from './WorkoutProfile'

type Props = { ftp: number; onBack: () => void; onWorkout: (workout: Workout) => void }

export function WorkoutSelector({ ftp, onBack, onWorkout }: Props) {
  const [readiness, setReadiness] = useState<Readiness>('steady')
  const [minutes, setMinutes] = useState(40)
  const workout = makeWorkout(readiness, minutes)
  const peak = Math.max(...workout.intervals.map(interval => interval.ftp))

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
              onClick={() => setReadiness(option.value)}>{option.label}</button>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">{readinessOptions.find(option => option.value === readiness)?.detail}</p>
      </section>
      <section className="panel" aria-labelledby="duration">
        <h2 id="duration" className="mb-4 text-muted">Dauer</h2>
        <div className="grid grid-cols-4 gap-2">
          {[20, 30, 40, 60].map(option => (
            <button key={option} className="choice text-sm" aria-pressed={minutes === option}
              onClick={() => setMinutes(option)}>{option} Min.</button>
          ))}
        </div>
      </section>
      <h2 className="text-center text-muted">Vorschau</h2>
      <section className="panel" aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold">{workout.name}</h3>
          <span className="shrink-0 text-sm text-muted">FTP {ftp} W</span>
        </div>
        <WorkoutProfile workout={workout} className="my-4 h-32 w-full rounded-xs bg-black" />
        <p className="text-sm text-muted">{minutes} min · {workout.intervals.length} Intervalle · max. {Math.round(peak * ftp)} W</p>
        <p className="mt-1 text-sm text-muted">Einrollen mit {intervalLabel(workout.intervals[0], ftp)} W</p>
        <button className="action mt-5 min-h-11 w-full" onClick={() => onWorkout(workout)}>Workout öffnen</button>
      </section>
    </div>
  )
}
