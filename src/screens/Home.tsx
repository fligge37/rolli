import { Capacitor } from '@capacitor/core'
import { useState } from 'react'
import { bluetooth } from '../ble'
import type { BluetoothState, Role } from '../ble'
import { previousWorkouts, workoutDuration } from '../workouts'
import type { Ride, Workout } from '../workouts'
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
  history: Ride[]
  onFtp: (value: string) => void
  onGenerate: () => void
  onWorkout: (workout: Workout) => void
}

export function Home({ state, ftp, ftpValid, history, onFtp, onGenerate, onWorkout }: HomeProps) {
  const rides = history.length ? history : previousWorkouts
  return (
    <div className="mx-auto max-w-lg space-y-2.5">
      <h1 className="sr-only">Rolli</h1>
      <Devices state={state} />
      <section className="panel flex items-center justify-between">
        <label className="cursor-text text-muted">
          FTP
          <span className="mt-2 flex items-baseline leading-none gap-1.5 text-sm/none">
            <input className="min-w-[3ch] text-2xl/6 font-bold text-white" style={{ width: Math.min(ftp.length, 4) + 'ch' }}
              inputMode="numeric" maxLength={4} value={ftp} aria-invalid={!ftpValid}
              onFocus={event => event.target.select()} onChange={event => onFtp(event.target.value)} />
            Watt
          </span>
        </label>
        <button className="action" onClick={onGenerate} disabled={!ftpValid}>Workout</button>
      </section>
      {!ftpValid && <p className="text-sm text-red-400" role="status">Gib eine ganze Zahl zwischen 1 und 1.000 W ein.</p>}
      <section aria-labelledby="past-heading">
        <h2 id="past-heading" className="mb-2.5 text-center text-muted">Vergangene Workouts</h2>
        <ul className="divide-y divide-white/15 rounded-2xl bg-panel">
          {rides.map(({ workout, date, watts, demo, seconds }, index) => (
            <li key={index} className="flex min-h-14 items-center gap-2.5 px-4 py-2">
              <WorkoutProfile workout={workout} className="size-5 shrink-0 bg-black" />
              <div className="min-w-0 flex-1 text-sm">
                <h3 className="truncate font-bold">{workout.name}</h3>
                <p className="text-xs text-muted">
                  {date} · {seconds ? Math.ceil(seconds / 60) : workoutDuration(workout) / 60} min
                  {watts != null && ' · ' + watts + ' W'}{demo && ' · Demo'}
                </p>
              </div>
              <button className="action border border-brand bg-transparent text-brand" disabled={!ftpValid}
                aria-label={workout.name + ' wiederholen'} onClick={() => onWorkout(workout)}>Wiederholen</button>
            </li>
          ))}
        </ul>
        {!history.length && <p className="mt-2 text-center text-xs text-muted">Beispieldaten</p>}
      </section>
    </div>
  )
}
