import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { bluetooth } from '../ble'
import type { BluetoothState } from '../ble'
import { Erg } from '../ble/erg'
import { keepAwake } from '../export'
import { Recording, recordSample, threeSecondAverages, type RecordedSample } from '../recording'
import { WorkoutExport } from './WorkoutExport'
import { demoSample, sampleAt, targetWatts } from '../ride'
import { summarizeRide, type Draft, type FinishedRide } from '../history'
import { saveDraft } from '../storage'
import { Intervals } from './Intervals'
import { formatTime, intervalAt, intervalLabel, powerZone, workoutDuration } from '../workouts'
import type { Workout } from '../workouts'
import { Icon } from './icons'
import { WorkoutChart } from './WorkoutChart'
import { WorkoutStats } from './WorkoutStats'

type Clock = { base: number; startedAt?: number }

function elapsedAt(clock: Clock, total: number) {
  const sinceStart = clock.startedAt === undefined ? 0 : (performance.now() - clock.startedAt) / 1000
  return Math.min(total, clock.base + sinceStart)
}

export function WorkoutScreen({ workout, ftp, weightKg, state, onExit, onLeave, draft, finishDraft }: {
  workout: Workout
  ftp: number
  weightKg: number
  state: BluetoothState
  draft?: Draft
  finishDraft?: boolean
  onExit: (finished?: FinishedRide) => Promise<void>
  onLeave: () => void
}) {
  const total = workoutDuration(workout)
  const [clock, setClock] = useState<Clock>({ base: draft?.position ?? 0 })
  const [elapsed, setElapsed] = useState(Math.floor(clock.base))
  const [changes, setChanges] = useState(draft?.changes ?? [{ at: 0, percent: 100 }])
  const [samples, setSamples] = useState<RecordedSample[]>(draft?.recording.samples ?? [])
  const current = samples.at(-1)
  const chartSamples = useMemo(() => threeSecondAverages(samples), [samples])
  const [recording] = useState(() => new Recording(draft?.recording))
  const [storageWarning, setStorageWarning] = useState('')
  const [warning, setWarning] = useState('')
  const [erg] = useState(() => new Erg(bluetooth, setWarning))
  const [ergEnabled, setErgEnabled] = useState(draft?.ergEnabled ?? true)
  const [stopping, setStopping] = useState(false)
  const [finishing, setFinishing] = useState(finishDraft ?? false)
  const capable = state.trainer.status === 'connected' && ['locked', 'ready'].includes(state.control)
  const [demo] = useState(() => draft?.demo ?? ![state.trainer, state.heart].some(device =>
    device.status === 'connected' || device.status === 'connecting'))
  const complete = elapsed >= total
  const running = clock.startedAt !== undefined && !complete
  const { interval, index, end } = intervalAt(workout, elapsed)
  const next = workout.intervals[index + 1]
  const intensity = changes[changes.length - 1].percent
  const adjustedFtp = ftp * intensity / 100
  const target = targetWatts(workout, elapsed, ftp, changes)

  function checkpoint(position: number) {
    const saved = recording.snapshot(samples)
    if (!saved) return
    const next = Math.max(position, saved.samples.at(-1)!.at + 1)
    void saveDraft({ workout, ftp, weightKg, demo, changes, ergEnabled, recording: saved, position: next })
      .then(() => setStorageWarning(''))
      .catch(() => setStorageWarning('Zwischenspeichern fehlgeschlagen. Bitte vor dem Schließen FIT exportieren.'))
  }

  const autosave = useEffectEvent(() => checkpoint(elapsedAt(clock, total)))
  const hasSamples = samples.length > 0
  useEffect(() => {
    // First reading or changed settings.
    if (hasSamples) autosave()
  }, [hasSamples, changes, ergEnabled])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(autosave, 5_000)
    return () => window.clearInterval(timer)
  }, [running])

  function pause(finished = false) {
    const current = finished ? total : elapsedAt(clock, total)
    setElapsed(Math.floor(current))
    setClock({ base: current })
    recording.pause(samples.at(-1))
    // Start the write before a backgrounded web view can suspend React.
    checkpoint(current)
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
        const sample = demo ? demoSample(at, targetWatts(workout, at, ftp, changes), lastSample) : measured
        return [...previous, recordSample(sample, second, weightKg, lastSample)]
      })
    }
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [clock, demo, ftp, changes, running, total, workout, recording, weightKg])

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
    checkpoint(end)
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

  function saveWorkout() {
    const ride = summarizeRide(workout, recording, samples, ftp, changes, demo)
    const saved = recording.snapshot(samples)
    return onExit(ride && saved && { workout, ride, recording: saved })
  }

  if (finishing || complete) {
    return <WorkoutExport recording={recording} samples={samples} demo={demo}
      warning={[warning, storageWarning].filter(Boolean).join(' ')} stopping={stopping} onExit={saveWorkout}
      onLeave={onLeave} onBack={complete ? undefined : () => setFinishing(false)} />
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
        <div className="mt-auto flex min-h-0 max-h-[482px] flex-1 flex-col pt-5 tablet:max-h-none">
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
          {storageWarning && <p role="alert" className="text-red-400">{storageWarning}</p>}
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
