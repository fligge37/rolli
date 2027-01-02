import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { bluetooth } from '../ble'
import type { BluetoothState } from '../ble'
import { Erg } from '../ble/erg'
import { keepAwake } from '../export'
import { Recording, recordSample, threeSecondAverages, type RecordedSample } from '../recording'
import { WorkoutExport } from './WorkoutExport'
import { demoSample, sampleAt, targetWatts } from '../ride'
import type { Intensity } from '../ride'
import { formatTime, intervalAt, intervalLabel, powerZone, workoutDuration, zoneColors } from '../workouts'
import type { Workout } from '../workouts'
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
    <aside className="panel hidden min-h-0 flex-col tablet:row-span-2 tablet:flex">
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

export function WorkoutScreen({ workout, ftp, weightKg, state, onExit }: {
  workout: Workout
  ftp: number
  weightKg: number
  state: BluetoothState
  onExit: (plan?: Workout) => void
}) {
  const total = workoutDuration(workout)
  const [clock, setClock] = useState<Clock>({ base: 0 })
  const [elapsed, setElapsed] = useState(0)
  const [changes, setChanges] = useState([{ at: 0, percent: 100 }])
  const [samples, setSamples] = useState<RecordedSample[]>([])
  const current = samples.at(-1)
  const chartSamples = useMemo(() => threeSecondAverages(samples), [samples])
  const [recording] = useState(() => new Recording())
  const [warning, setWarning] = useState('')
  const [erg] = useState(() => new Erg(bluetooth, setWarning))
  const [ergEnabled, setErgEnabled] = useState(true)
  const [stopping, setStopping] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const capable = state.trainer.status === 'connected' && ['locked', 'ready'].includes(state.control)
  const [demo] = useState(() => ![state.trainer, state.heart].some(device =>
    device.status === 'connected' || device.status === 'connecting'))
  const complete = elapsed >= total
  const running = clock.startedAt !== undefined && !complete
  const { interval, index, end } = intervalAt(workout, elapsed)
  const next = workout.intervals[index + 1]
  const intensity = changes[changes.length - 1].percent
  const adjustedFtp = ftp * intensity / 100
  const target = targetWatts(workout, elapsed, adjustedFtp)

  function pause(finished = false) {
    const current = finished ? total : elapsedAt(clock, total)
    setElapsed(Math.floor(current))
    setClock({ base: current })
    recording.pause(samples.at(-1))
    setStopping(true)
    void erg.stop().finally(() => setStopping(false))
  }

  const finish = useEffectEvent(() => pause(true))
  const onHidden = useEffectEvent(() => {
    if (running) pause()
  })

  useEffect(() => {
    const visibility = () => { if (document.hidden) onHidden() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', onHidden)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', onHidden)
      void erg.stop()
    }
  }, [erg])

  useEffect(() => {
    if (!running) return
    keepAwake(true)
    return () => keepAwake(false)
  }, [running])

  useEffect(() => {
    if (running) erg.update(target)
  }, [running, erg, target, state.control, state.trainer.status, state.target])

  useEffect(() => {
    if (!running) return
    let last = -1
    function tick() {
      const at = Math.floor(elapsedAt(clock, total))
      if (at === last) return
      last = at
      if (at >= total) {
        finish()
        return
      }
      setElapsed(at)
      const second = recording.second()
      const measured = sampleAt(bluetooth.getSnapshot(), at)
      setSamples(previous => {
        const lastSample = previous.at(-1)
        if (lastSample?.at === at || lastSample?.second === second) return previous
        const sample = demo ? demoSample(at, targetWatts(workout, at, adjustedFtp), lastSample) : measured
        return [...previous, recordSample(sample, second, weightKg, lastSample)]
      })
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [clock, demo, adjustedFtp, running, total, workout, recording, weightKg])

  function toggleClock() {
    if (running) {
      pause()
    } else {
      recording.start()
      if (ergEnabled && capable && !demo) {
        setWarning('')
        erg.start(target)
      }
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
    if (running) pause()
    if (!samples.length && !running) onExit()
    else setFinishing(true)
  }

  if (finishing || complete) {
    return <WorkoutExport recording={recording} samples={samples} demo={demo}
      warning={warning} stopping={stopping} onExit={() => onExit(samples.length ? workout : undefined)}
      onBack={complete ? undefined : () => setFinishing(false)} />
  }

  return (
    <div className="workout">
      <h1 className="sr-only">{workout.name}</h1>
      <WorkoutStats ftp={ftp} target={target} elapsed={elapsed} total={total}
        start={end - interval.seconds} duration={interval.seconds} demo={demo} samples={samples}
        current={current} />
      <Intervals workout={workout} index={index} ftp={ftp} changes={changes} elapsed={elapsed} />
      <div className="timeline flex min-h-0 flex-1 flex-col tablet:col-span-2">
        <p className="text-center text-muted tablet:hidden">
          {next
            ? 'Nächstes: ' + formatTime(next.seconds) + ' - ' + intervalLabel(next, adjustedFtp) + 'W - Z' + powerZone(next.ftp * intensity / 100)
            : 'Letztes Intervall'}
        </p>
        <div className="mt-auto flex min-h-0 max-h-[482px] flex-1 flex-col tablet:max-h-none tablet:pt-2">
          <WorkoutChart workout={workout} ftp={ftp} changes={changes} elapsed={elapsed} samples={chartSamples} />
          <div className="mt-3 flex items-center justify-center gap-9 tablet:gap-11" aria-label="Trainingssteuerung">
            <button className="grid size-11 place-items-center rounded-full bg-[#262628] tablet:size-12"
              aria-label="Workout beenden" disabled={stopping} onClick={exitWorkout}><Icon name="stop" /></button>
            <button className="grid size-14 place-items-center rounded-full bg-white text-black tablet:size-16"
              disabled={stopping || (!running && state.trainer.status === 'connecting')}
              aria-label={running ? 'Pause' : elapsed ? 'Fortsetzen' : 'Workout starten'}
              onClick={toggleClock}>
              <Icon name={running ? 'pause' : 'play'} size={26} />
            </button>
            <button className="grid size-11 place-items-center rounded-full bg-[#262628] tablet:size-12"
              aria-label="Intervall überspringen" onClick={skipInterval} disabled={!next}><Icon name="skip" size={24} /></button>
          </div>
          <div className="mx-auto mt-3.5 flex w-[96%] max-w-[422px] items-center justify-between rounded-2xl bg-panel tablet:min-h-[52px]">
            <button className="grid size-11 place-items-center" aria-label="Intensität senken" disabled={intensity <= 50}
              onClick={() => adjust(intensity - 5)}><Icon name="minus" size={16} /></button>
            <strong className="font-medium tabular-nums tablet:text-xl">{intensity} %</strong>
            <button className="grid size-11 place-items-center" aria-label="Intensität erhöhen" disabled={intensity >= 120}
              onClick={() => adjust(intensity + 5)}><Icon name="plus" size={16} /></button>
          </div>
        </div>
      </div>
      <div className="text-center text-xs text-muted tablet:col-span-2">
        {warning && <p role="alert" className="text-red-400">{warning}</p>}
        <span role="status">
          {demo ? 'Demo' : state.trainer.status === 'lost' ? 'Rolle getrennt' :
            state.trainer.status === 'connecting' ? 'Rolle wird verbunden …' :
            state.control === 'reconnect' ? 'Rolle neu verbinden' :
            !capable ? 'Ohne ERG-Steuerung' : stopping ? 'Rolle wird gestoppt …' :
            !running ? (
              <button className="min-h-8 px-3 text-purple-300" aria-pressed={ergEnabled} onClick={() => setErgEnabled(!ergEnabled)}>
                ERG beim Start {ergEnabled ? 'an' : 'aus'}
              </button>
            ) : !ergEnabled || warning ? 'Ohne ERG-Steuerung' :
              state.target === undefined ? 'ERG wird angefordert …' : 'ERG · ' + state.target + ' W bestätigt'}
          {state.heart.status === 'lost' && ' · Pulsgurt getrennt'}
        </span>
      </div>
    </div>
  )
}
