import { useEffect, useRef, useState } from 'react'
import { bluetooth } from '../ble'
import type { BluetoothState } from '../ble'
import { average, demoSample, sampleAt, targetWatts } from '../ride'
import type { Intensity, Sample } from '../ride'
import { formatTime, intervalAt, intervalLabel, powerZone, workoutDuration, zoneColors } from '../workouts'
import type { Ride, Workout } from '../workouts'
import { Icon } from './icons'
import { WorkoutChart } from './WorkoutChart'
import { WorkoutStats } from './WorkoutStats'

type Clock = { base: number; startedAt?: number }

function elapsedAt(clock: Clock, total: number) {
  const sinceStart = clock.startedAt === undefined ? 0 : (performance.now() - clock.startedAt) / 1000
  return Math.min(total, clock.base + sinceStart)
}

function Intervals({ workout, index, ftp, changes, elapsed }: {
  workout: Workout
  index: number
  ftp: number
  changes: Intensity[]
  elapsed: number
}) {
  const active = useRef<HTMLLIElement>(null)
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [index])

  return (
    <aside className="panel hidden min-h-0 flex-col tablet:flex">
      <h2 className="mb-4 text-xl text-muted">INTERVALS</h2>
      <ol className="-mx-4 space-y-2.5 overflow-y-auto px-4 tabular-nums">
        {workout.intervals.map((item, i) => {
          const end = workout.intervals.slice(0, i + 1).reduce((sum, interval) => sum + interval.seconds, 0)
          const current = i === index && elapsed < end
          const factor = (changes.findLast(change => change.at < end)?.percent ?? 100) / 100
          const color = zoneColors[powerZone(item.ftp * factor)]
          return (
            <li key={i} ref={current ? active : undefined} aria-current={current ? 'step' : undefined}
              className="relative flex min-h-10 items-center justify-between rounded px-2.5 lg:text-xl"
              style={{ backgroundColor: elapsed >= end ? color + '42' : color }}>
              {current && <span className="absolute -left-4 border-y-8 border-l-[11px] border-y-transparent border-l-white" />}
              <span>{formatTime(item.seconds)}</span>
              <span>{intervalLabel(item, ftp * factor)} Watt</span>
            </li>
          )
        })}
      </ol>
    </aside>
  )
}

export function WorkoutScreen({ workout, ftp, state, onExit }: {
  workout: Workout
  ftp: number
  state: BluetoothState
  onExit: (ride?: Ride) => void
}) {
  const total = workoutDuration(workout)
  const [clock, setClock] = useState<Clock>({ base: 0 })
  const [elapsed, setElapsed] = useState(0)
  const [changes, setChanges] = useState([{ at: 0, percent: 100 }])
  const [samples, setSamples] = useState<Sample[]>([])
  const [demo] = useState(() => ![state.trainer, state.heart].some(device =>
    device.status === 'connected' || device.status === 'connecting'))
  const complete = elapsed >= total
  const running = clock.startedAt !== undefined && !complete
  const { interval, index, end } = intervalAt(workout, elapsed)
  const next = workout.intervals[index + 1]
  const intensity = changes[changes.length - 1].percent
  const adjustedFtp = ftp * intensity / 100
  const target = targetWatts(workout, elapsed, adjustedFtp)

  useEffect(() => {
    if (!running) return

    let last = -1
    function tick() {
      const at = Math.floor(elapsedAt(clock, total))
      if (at === last) return
      last = at
      setElapsed(at)
      if (at >= total) return
      const measured = sampleAt(bluetooth.getSnapshot(), at)
      setSamples(previous => {
        const lastSample = previous.at(-1)
        if (lastSample?.at === at) return previous
        const sample = demo ? demoSample(at, targetWatts(workout, at, adjustedFtp), lastSample) : measured
        return [...previous, sample]
      })
    }
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [clock, demo, adjustedFtp, running, total, workout])

  function toggleClock() {
    if (running) {
      const current = elapsedAt(clock, total)
      setElapsed(Math.floor(current))
      setClock({ base: current })
    } else {
      setClock({ base: clock.base, startedAt: performance.now() })
    }
  }

  function skipInterval() {
    setElapsed(end)
    setClock({ base: end, startedAt: running && end < total ? performance.now() : undefined })
  }

  function adjust(percent: number) {
    setChanges(previous => [...previous.filter(change => change.at < elapsed), { at: elapsed, percent }])
  }

  function exitWorkout() {
    if ((running || (elapsed > 0 && !complete)) && !window.confirm('Workout beenden und zur Übersicht zurückkehren?')) return
    onExit(samples.length ? {
      workout, demo, seconds: samples.length, watts: average(samples, 'watts'),
      date: new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'short' }),
    } : undefined)
  }

  return (
    <div className="workout">
      <h1 className="sr-only">{workout.name}</h1>
      <WorkoutStats ftp={ftp} target={target} elapsed={elapsed} total={total}
        start={end - interval.seconds} duration={interval.seconds} demo={demo} samples={samples}
        current={samples.at(-1)} />
      <div className="timeline grid min-h-0 flex-1 grid-cols-1 gap-2.5 tablet:grid-cols-3">
        <div className="flex min-h-0 flex-col tablet:col-span-2">
          <p className="text-center text-muted tablet:hidden">
            {complete ? 'Workout abgeschlossen' : next
              ? 'Nächstes: ' + formatTime(next.seconds) + ' - ' + intervalLabel(next, adjustedFtp) + 'W - Z' + powerZone(next.ftp * intensity / 100)
              : 'Letztes Intervall'}
          </p>
          <div className="mt-auto flex min-h-0 max-h-[482px] flex-1 flex-col pt-7 tablet:max-h-none">
            <WorkoutChart workout={workout} ftp={ftp} changes={changes} elapsed={elapsed} samples={samples} />
            <div className="mt-3 flex items-center justify-center gap-9 tablet:gap-11" aria-label="Trainingssteuerung">
              <button className="grid size-11 place-items-center rounded-full bg-[#262628] tablet:size-12"
                aria-label="Workout beenden" onClick={exitWorkout}><Icon name="stop" /></button>
              <button className="grid size-14 place-items-center rounded-full bg-white text-black tablet:size-16"
                aria-label={complete ? 'Zur Übersicht' : running ? 'Pause' : elapsed ? 'Fortsetzen' : 'Workout starten'}
                onClick={complete ? exitWorkout : toggleClock}>
                <Icon name={complete ? 'back' : running ? 'pause' : 'play'} size={26} />
              </button>
              <button className="grid size-11 place-items-center rounded-full bg-[#262628] tablet:size-12"
                aria-label="Intervall überspringen" onClick={skipInterval} disabled={complete || !next}><Icon name="skip" size={24} /></button>
            </div>
            <div className="mx-auto mt-3.5 flex w-[96%] max-w-[422px] items-center justify-between rounded-2xl bg-panel tablet:min-h-[52px]">
              <button className="grid size-11 place-items-center" aria-label="Intensität senken" disabled={complete || intensity <= 50}
                onClick={() => adjust(intensity - 5)}><Icon name="minus" size={16} /></button>
              <strong className="font-medium tabular-nums tablet:text-xl">{intensity} %</strong>
              <button className="grid size-11 place-items-center" aria-label="Intensität erhöhen" disabled={complete || intensity >= 120}
                onClick={() => adjust(intensity + 5)}><Icon name="plus" size={16} /></button>
            </div>
          </div>
        </div>
        <Intervals workout={workout} index={index} ftp={ftp} changes={changes} elapsed={elapsed} />
      </div>
      <p className="text-center text-xs text-muted tablet:w-2/3" role="status">
        {complete ? 'Workout abgeschlossen' : demo ? 'Demo' : state.trainer.status === 'lost' ? 'Rolle getrennt' :
          state.heart.status === 'lost' ? 'Pulsgurt getrennt' : 'Ohne ERG-Steuerung'}
      </p>
    </div>
  )
}
