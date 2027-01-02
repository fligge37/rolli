import { useState } from 'react'
import { average } from '../ride'
import type { RecordedSample } from '../recording'
import { calories } from '../rideMetrics'
import { formatTime, powerZone, zoneColors } from '../workouts'

function Zone({ zone }: { zone: number }) {
  return (
    <span className="rounded-full px-2 py-1 text-[10px]/none font-bold text-white tablet:text-base/none"
      style={{ backgroundColor: zone === 3 ? 'var(--color-connected)' : zoneColors[zone] }}>
      Z{zone}
    </span>
  )
}

function PulseZone({ bpm, demo }: { bpm?: number; demo: boolean }) {
  const [max, setMax] = useState(() => demo ? 190 : Number(localStorage.getItem('rolli.maxBpm')))
  const zone = bpm && max ? Math.max(1, Math.min(5, Math.floor(10 * bpm / max) - 4)) : undefined

  function editMax() {
    const input = window.prompt('Maximale Herzfrequenz in bpm für deine Pulszonen', max ? String(max) : '')
    if (input === null) return
    const value = Number(input)
    if (!Number.isInteger(value) || value < 1 || value > 300) {
      window.alert('Gib eine ganze Zahl zwischen 1 und 300 ein.')
      return
    }
    setMax(value)
    if (!demo) localStorage.setItem('rolli.maxBpm', String(value))
  }

  return (
    <button className="text-xs text-muted" onClick={editMax} aria-label="Maximale Herzfrequenz einstellen">
      {zone ? <Zone zone={zone} /> : 'HFmax'}
    </button>
  )
}

type StatsProps = {
  ftp: number
  target: number
  elapsed: number
  total: number
  start: number
  duration: number
  current?: RecordedSample
  samples: RecordedSample[]
  demo: boolean
}

export function WorkoutStats({ ftp, target, elapsed, total, start, duration, current, samples, demo }: StatsProps) {
  const complete = elapsed === total
  const watts = current?.watts
  const metrics = current?.metrics
  return (
    <section className="workout-stats grid gap-2.5 tabular-nums" aria-label="Trainingswerte">
      <div className="stat power-card row-span-2">
        <h2 className="flex items-center justify-between text-power">
          WATT <Zone zone={powerZone((watts ?? target) / ftp)} />
        </h2>
        <p aria-label="Leistung und Ziel"
          className={'power-reading my-auto whitespace-nowrap leading-none font-bold ' + (Math.max(watts ?? 0, target) >= 1000 ? 'compact' : '')}>
          {watts ?? '–'}<span className="font-normal text-muted"> / {complete ? '–' : target}</span>
        </p>
        <div className="mt-auto text-xs/5 text-muted tablet:text-base/7">
          <p><strong className="text-xl/6 text-white tablet:text-[32px]/9">{average(samples, 'watts', start) ?? '–'}</strong> / Interval</p>
          <p><strong className="text-xl/6 text-white tablet:text-[32px]/9">{average(samples, 'watts') ?? '–'}</strong> / Total</p>
        </div>
      </div>
      <div className="stat">
        <h2 className="flex items-center justify-between text-pulse">
          HR <PulseZone bpm={current?.bpm} demo={demo} />
        </h2>
        <p className="reading" aria-label="Puls und Durchschnitt"><strong>{current?.bpm ?? '–'}</strong> / {average(samples, 'bpm') ?? '–'}</p>
      </div>
      <div className="stat col-start-2 row-start-2">
        <h2 className="text-rpm">RPM</h2>
        <p className="reading" aria-label="Trittfrequenz und Durchschnitt">
          <strong>{current?.cadence != null ? Math.round(current.cadence) : '–'}</strong> / {average(samples, 'cadence') ?? '–'}
        </p>
      </div>
      <div className="stat">
        <h2>TOTAL</h2>
        <p className="reading"><strong>{formatTime(elapsed)}</strong> / {formatTime(total)}</p>
      </div>
      <div className="stat">
        <h2>KILOMETER</h2>
        <p className="reading"><strong>{metrics ? (metrics.distance / 1000).toFixed(1) : '–'}</strong></p>
      </div>
      <div className="stat">
        <h2>INTERVAL</h2>
        <p className="reading"><strong>{formatTime(start + duration - elapsed)}</strong> / {formatTime(duration)}</p>
      </div>
      <div className="stat">
        <h2>KCAL</h2>
        <p className="reading"><strong>{metrics ? calories(metrics) : '–'}</strong></p>
      </div>
    </section>
  )
}
