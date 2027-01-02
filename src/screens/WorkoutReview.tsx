import { useEffect, useState } from 'react'
import { rideDate, type HistoryEntry } from '../history'
import { exportFit } from '../export'
import { loadRide } from '../storage'
import { formatTime, workoutDuration } from '../workouts'
import { Icon } from './icons'
import { Intervals } from './Intervals'
import { WorkoutChart } from './WorkoutChart'
import { WorkoutProfile } from './WorkoutProfile'
import { ReviewStats } from './WorkoutStats'

type ReviewProps = {
  entry: HistoryEntry
  canRepeat: boolean
  onBack: () => void
  onRepeat: () => void
}

export function WorkoutReview({ entry: { workout, ride }, canRepeat, onBack, onRepeat }: ReviewProps) {
  const total = workoutDuration(workout)
  const [data, setData] = useState<Awaited<ReturnType<typeof loadRide>>>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const startedAt = ride?.startedAt
  useEffect(() => {
    if (startedAt === undefined) return
    let active = true
    loadRide(startedAt).catch(() => ({ chart: [] })).then(result => {
      if (active) setData(result)
    })
    return () => { active = false }
  }, [startedAt])

  async function share() {
    if (!ride || !data?.recording) return
    setBusy(true)
    try {
      const result = await exportFit(data.recording, data.recording.samples, ride.demo)
      setMessage(result === 'abgebrochen' ? 'Teilen abgebrochen.' :
        result === 'geteilt' ? 'FIT-Datei geteilt.' : 'Download angefordert. Bitte prüfe deine Downloads.')
    } catch {
      setMessage('Export fehlgeschlagen. Bitte versuche es erneut.')
    } finally {
      setBusy(false)
    }
  }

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
        <div className="timeline flex min-h-0 flex-1 flex-col pt-5 tablet:col-span-2">
          {data && !data.chart.length && <p className="mb-5 text-center text-sm text-muted">Nur das Intervallprofil ist verfügbar.</p>}
          <WorkoutChart workout={workout} ftp={ride.ftp} changes={ride.changes} elapsed={ride.elapsed} samples={data?.chart ?? []} />
        </div>
      </> : (
        <section className="panel space-y-4">
          <WorkoutProfile workout={workout} className="h-32 rounded bg-black" />
          <p className="font-bold">{formatTime(total)} min · {workout.intervals.length} {workout.intervals.length === 1 ? 'Intervall' : 'Intervalle'}</p>
          <p className="text-sm text-muted">Für dieses ältere Workout ist nur der Plan gespeichert.</p>
        </section>
      )}
      <footer className="tablet:col-span-2">
        {!canRepeat && <p className="mb-2 text-center text-sm text-muted">Prüfe zuerst FTP und Gewicht auf der Startseite.</p>}
        {message && <p className="mb-2 text-center text-sm text-muted" role="status">{message}</p>}
        <div className="mx-auto flex max-w-[422px] gap-2">
          {data?.recording && <button className="choice min-h-11 flex-1" disabled={busy} onClick={share}>
            {busy ? 'Exportiere …' : 'FIT exportieren'}
          </button>}
          <button className="action min-h-11 flex-1" onClick={onRepeat} disabled={!canRepeat || busy}>Wiederholen</button>
        </div>
      </footer>
    </div>
  )
}
