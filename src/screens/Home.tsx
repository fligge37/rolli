import { Capacitor } from '@capacitor/core'
import { useState } from 'react'
import { bluetooth } from '../ble'
import type { BluetoothState, Role } from '../ble'
import { formatTime, workoutDuration } from '../workouts'
import { rideDate, type Draft, type HistoryEntry } from '../history'
import { activeSeconds } from '../recording'
import { Icon } from './icons'
import { WorkoutProfile } from './WorkoutProfile'

const devices = [
  { role: 'trainer', title: 'Rolle', icon: 'bike' },
  { role: 'heart', title: 'Pulsgurt', icon: 'heart' },
] as const

const connectionLabels = {
  idle: 'Nicht verbunden',
  connecting: 'Verbindet …',
  connected: 'Verbunden',
  disconnecting: 'Trennt …',
  lost: 'Verbindung verloren',
  error: 'Verbindung fehlgeschlagen',
}

function Devices({ state }: { state: BluetoothState }) {
  const [webNotice, setWebNotice] = useState(false)
  const { scan } = state

  function search(role: Role) {
    if (Capacitor.getPlatform() === 'web') {
      setWebNotice(true)
      return
    }
    void bluetooth.scan(role)
  }

  return (
    <section className="panel" aria-labelledby="devices-heading">
      <h2 id="devices-heading" className="mb-6 text-muted">Geräte</h2>
      {devices.map(({ role, title, icon }) => {
        const connection = state[role]
        const connected = connection.status === 'connected'
        const scanning = scan?.role === role && scan.active
        const busy = connection.status === 'connecting' || connection.status === 'disconnecting'

        return (
          <div key={role} className="flex items-center gap-2.5">
            <Icon name={icon} />
            <div className={'flex min-w-0 flex-1 items-center justify-between gap-2 ' +
              (role === 'trainer' ? 'border-b border-white/15 pb-3.5' : 'pt-3.5')}>
              <div className="min-w-0">
                <h3 className="font-bold text-xl">{title}</h3>
                <p className="truncate text-sm/4 text-muted">
                  {connected && <span className="mr-1.5 inline-block size-2.5 rounded-full bg-connected" />}
                  {connected && connection.device?.name || connectionLabels[connection.status]}
                </p>
                {connection.message && connection.status !== 'idle' && <p className="text-xs text-muted">{connection.message}</p>}
              </div>
              <button className={connected ? 'action bg-brand/20 text-brand' : 'action'}
                aria-label={title + (connected ? ' trennen' : ' verbinden')}
                disabled={busy || (Boolean(scan?.active) && !connected)}
                onClick={() => connected ? void bluetooth.disconnect(role) : search(role)}>
                {connected ? 'Trennen' : scanning ? 'Sucht …' : 'Verbinden'}
              </button>
            </div>
          </div>
        )
      })}
      {webNotice && <p className="mt-3 text-sm text-muted" role="status">Die Gerätesuche ist in der iOS-App verfügbar.</p>}
      {scan && (
        <div className="mt-3">
          <div className="flex items-center justify-between gap-2">
            <strong>{scan.role === 'trainer' ? 'Rolle auswählen' : 'Pulsgurt auswählen'}</strong>
            <button className="min-h-11 text-purple-300" onClick={() => void bluetooth.stopScan(true)}>Schließen</button>
          </div>
          {scan.devices.map(device => (
            <button key={device.deviceId} className="block min-h-11 w-full truncate border-t border-white/15 text-left"
              onClick={() => void bluetooth.connect(scan.role, device)}>
              {device.name || device.deviceId}
            </button>
          ))}
          {scan.error && <p className="text-sm text-red-400" role="status">{scan.error}</p>}
          {!scan.error && !scan.devices.length && (
            <p className="text-sm" role="status">{scan.active ? 'Suche läuft …' : 'Keine Geräte gefunden.'}</p>
          )}
          {!scan.active && !scan.all && (
            <button className="min-h-11 text-purple-300" onClick={() => void bluetooth.scan(scan.role, true)}>
              Alle BLE-Geräte suchen
            </button>
          )}
        </div>
      )}
    </section>
  )
}

type HomeProps = {
  state: BluetoothState
  ftp: string
  ftpValid: boolean
  weight: string
  weightValid: boolean
  onWeight: (value: string) => void
  history: HistoryEntry[]
  drafts: Draft[]
  storageError: boolean
  onRecover: (draft: Draft, finish: boolean) => void
  onDiscard: (draft: Draft) => void
  onFtp: (value: string) => void
  onGenerate: () => void
  onReview: (entry: HistoryEntry) => void
}

export function Home({ state, ftp, ftpValid, weight, weightValid, history, onFtp, onWeight, onGenerate, onReview,
  drafts, storageError, onRecover, onDiscard }: HomeProps) {
  const canStart = ftpValid && weightValid
  return (
    <div className="page">
      <h1 className="sr-only tablet:not-sr-only tablet:col-span-full tablet:text-3xl tablet:font-bold">Rolli</h1>
      {storageError && <p className="col-span-full text-red-400" role="alert">
        Lokale Aufzeichnungen konnten nicht geladen werden. Bitte vor dem Schließen FIT exportieren.
      </p>}
      {drafts.map(draft => {
        const complete = draft.position >= workoutDuration(draft.workout)
        return (
          <section className="panel col-span-full space-y-3" key={draft.recording.startedAt}>
            <h2 className="text-muted">{complete ? 'Workout noch nicht gespeichert' : 'Unterbrochenes Workout'}</h2>
            <div>
              <h3 className="text-xl font-bold">{draft.workout.name}</h3>
              <p className="text-sm text-muted">{rideDate(draft.recording)} · {formatTime(activeSeconds(draft.recording.periods))} min
                {draft.demo && ' · Demo'}</p>
            </div>
            {!complete && !draft.demo && <p>Verbinde deine Geräte vor dem Fortsetzen.</p>}
            <div className="flex flex-wrap gap-2">
              {!complete && <button className="action min-h-11 flex-1" onClick={() => onRecover(draft, false)}>Fortsetzen</button>}
              <button className="choice min-h-11 grow px-3" onClick={() => onRecover(draft, true)}>Zum Abschluss</button>
              <button className="min-h-11 px-2 text-purple-300" onClick={() => onDiscard(draft)}>Verwerfen</button>
            </div>
          </section>
        )
      })}
      <Devices state={state} />
      <section className="rider-settings panel grid content-between gap-4">
        <label className="cursor-text text-muted">
          FTP
          <span className="mt-2 flex items-baseline leading-none gap-1.5 text-sm/none tablet:text-xl">
            <input className="min-w-[3ch] text-2xl/6 font-bold text-white tablet:text-4xl lg:text-5xl" style={{ width: Math.min(ftp.length, 4) + 'ch' }}
              inputMode="numeric" maxLength={4} value={ftp} aria-invalid={!ftpValid}
              onFocus={event => event.target.select()} onChange={event => onFtp(event.target.value)} />
            Watt
          </span>
        </label>
        <label className="cursor-text text-muted">
          Gewicht
          <span className="mt-2 flex items-baseline gap-1.5 text-sm/none tablet:text-xl">
            <input className="min-w-[3ch] text-2xl/6 font-bold text-white tablet:text-4xl lg:text-5xl" style={{ width: weight.length + 'ch' }}
              inputMode="decimal" maxLength={5} value={weight} aria-invalid={!weightValid}
              onFocus={event => event.target.select()} onChange={event => onWeight(event.target.value)} />
            kg
          </span>
        </label>
        <button className="action" onClick={onGenerate} disabled={!canStart}>Workout</button>
        {!ftpValid && <p className="col-span-full text-sm text-red-400" role="status">Gib eine ganze Zahl zwischen 1 und 1.000 W ein.</p>}
        {!weightValid && <p className="col-span-full text-sm text-red-400" role="status">Gib 20 bis 300 kg mit höchstens einer Nachkommastelle ein.</p>}
      </section>
      {history.length > 0 && <section className="col-span-full" aria-labelledby="past-heading">
        <h2 id="past-heading" className="mb-2.5 text-center text-muted tablet:my-4 tablet:text-left tablet:text-xl">Vergangene Workouts</h2>
        <ul className="grid gap-2.5 tablet:gap-4 tablet:lg:grid-cols-2">
          {history.map((entry, index) => (
            <li key={entry.ride?.startedAt ?? index} className="min-w-0 only:col-span-full">
              <PastWorkout entry={entry} onClick={() => onReview(entry)} />
            </li>
          ))}
        </ul>
      </section>}
    </div>
  )
}

function PastWorkout({ entry: { workout, ride }, onClick }: { entry: HistoryEntry; onClick: () => void }) {
  return (
    <button className="flex h-full w-full items-center gap-3 rounded-2xl bg-panel px-4 py-3 text-left hover:bg-white/15 tablet:gap-4 tablet:p-5"
      onClick={onClick}>
      <WorkoutProfile workout={workout} className="h-10 w-14 shrink-0 rounded bg-black tablet:h-14 tablet:w-28" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted tablet:text-sm">
          {ride ? rideDate(ride) : 'Trainingsplan'}
          {ride?.demo && ' · Demo'}
        </span>
        <strong className="my-1 block wrap-anywhere tablet:text-lg">{workout.name}</strong>
        <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm tabular-nums tablet:text-base">
          {ride ? <>
            <span className="flex gap-3">
              <span>{formatTime(ride.seconds)} min</span>
              {ride.watts !== undefined && <span>Ø {ride.watts} W</span>}
            </span>
            {ride.distance !== undefined && <span className="flex gap-3">
              <span>{(ride.distance / 1000).toFixed(1)} km</span>
              <span>{ride.kcal} kcal</span>
            </span>}
          </> : <span className="text-muted">{workoutDuration(workout) / 60} min · {workout.intervals.length} {workout.intervals.length === 1 ? 'Intervall' : 'Intervalle'}</span>}
        </span>
      </span>
      <span className="shrink-0 text-muted"><Icon name="chevron" /></span>
    </button>
  )
}
