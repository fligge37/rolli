import { useEffect, useState } from 'react'
import { loadChart, rideDate, type HistoryEntry, type RideSummary } from '../history'
import type { Sample } from '../ride'
import { formatTime, workoutDuration, type Workout } from '../workouts'
import { Icon } from './icons'
import { Intervals } from './Intervals'
import { WorkoutChart } from './WorkoutChart'
import { WorkoutProfile } from './WorkoutProfile'
import { ReviewStats } from './WorkoutStats'

function RecordedChart({ ride, workout }: { ride: RideSummary; workout: Workout }) {
  const [chart, setChart] = useState<Sample[]>()
  useEffect(() => {
    let active = true
    loadChart(ride.startedAt).catch(() => undefined).then(samples => {
      if (active) setChart(samples ?? [])
    })
    return () => { active = false }
  }, [ride.startedAt])

  return (
    <div className="timeline flex min-h-0 flex-1 flex-col pt-5 tablet:col-span-2">
      {chart && !chart.length && <p className="mb-5 text-center text-sm text-muted">Nur das Intervallprofil ist verfügbar.</p>}
      <WorkoutChart workout={workout} ftp={ride.ftp} changes={ride.changes} elapsed={ride.elapsed} samples={chart ?? []} />
    </div>
  )
}

type ReviewProps = {
  entry: HistoryEntry
  canRepeat: boolean
  onBack: () => void
  onRepeat: () => void
}

export function WorkoutReview({ entry: { workout, ride }, canRepeat, onBack, onRepeat }: ReviewProps) {
  const total = workoutDuration(workout)
  return (
    <div className={ride ? 'workout review' : 'mx-auto max-w-xl space-y-4'}>
      <header className="flex items-center gap-3 tablet:col-span-full">
        <button aria-label="Zurück" onClick={onBack} className="grid size-11 shrink-0 place-items-center rounded-full bg-panel">
          <Icon name="back" />
        </button>
        <div className="min-w-0">
          <h1 className="font-bold wrap-anywhere tablet:text-2xl">{workout.name}</h1>
          <p className="text-xs text-muted tablet:text-base">
            {ride ? rideDate(ride) : 'Trainingsplan'}
            {ride?.demo && ' · Demo'}
            {ride && ride.elapsed < total && ' · Vorzeitig beendet'}
          </p>
        </div>
      </header>
      {ride ? <>
        <ReviewStats ride={ride} total={total} count={workout.intervals.length} />
        <Intervals workout={workout} ftp={ride.ftp} changes={ride.changes} elapsed={ride.elapsed} />
        <RecordedChart ride={ride} workout={workout} />
      </> : (
        <section className="panel space-y-4">
          <WorkoutProfile workout={workout} className="h-32 rounded bg-black" />
          <p className="font-bold">{formatTime(total)} min · {workout.intervals.length} {workout.intervals.length === 1 ? 'Intervall' : 'Intervalle'}</p>
          <p className="text-sm text-muted">Für dieses ältere Workout ist nur der Plan gespeichert.</p>
        </section>
      )}
      <footer className="tablet:col-span-2">
        {!canRepeat && <p className="mb-2 text-center text-sm text-muted">Prüfe zuerst FTP und Gewicht auf der Startseite.</p>}
        <button className="action mx-auto flex min-h-11 w-full max-w-[422px]" onClick={onRepeat} disabled={!canRepeat}>
          Wiederholen
        </button>
      </footer>
    </div>
  )
}
