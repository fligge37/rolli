import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { bluetooth } from './ble'
import { Home } from './screens/Home'
import { WorkoutScreen } from './screens/WorkoutScreen'
import { WorkoutSelector } from './screens/WorkoutSelector'
import type { Ride, Workout } from './workouts'

type Screen =
  | { name: 'home' }
  | { name: 'selector' }
  | { name: 'workout'; workout: Workout }

const ftpKey = 'rolli.ftp'
const historyKey = 'rolli.history'

function loadHistory(): Ride[] {
  try {
    const rides = JSON.parse(localStorage.getItem(historyKey) ?? '[]')
    return Array.isArray(rides) ? rides : []
  } catch {
    return []
  }
}

export function RolliApp() {
  const state = useSyncExternalStore(bluetooth.subscribe, bluetooth.getSnapshot)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const [ftp, setFtp] = useState(() => localStorage.getItem(ftpKey) ?? '250')
  const [history, setHistory] = useState(loadHistory)
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [screen.name])

  function navigate(next: Screen) {
    if (screen.name === 'home') void bluetooth.stopScan(true)
    setScreen(next)
  }

  function updateFtp(value: string) {
    setFtp(value)
    if (validFtp(value)) localStorage.setItem(ftpKey, value)
  }

  function exit(ride?: Ride) {
    if (ride) {
      const updated = [ride, ...history].slice(0, 30)
      setHistory(updated)
      localStorage.setItem(historyKey, JSON.stringify(updated))
    }
    navigate({ name: 'home' })
  }

  const openWorkout = (workout: Workout) => navigate({ name: 'workout', workout })

  return (
    <main className="mx-auto max-w-[1194px] focus:outline-none" ref={main} tabIndex={-1}>
      {screen.name === 'home' && (
        <Home state={state} ftp={ftp} history={history} onFtp={updateFtp} ftpValid={validFtp(ftp)}
          onGenerate={() => navigate({ name: 'selector' })} onWorkout={openWorkout} />
      )}
      {screen.name === 'selector' && (
        <WorkoutSelector ftp={Number(ftp)} onBack={() => exit()} onWorkout={openWorkout} />
      )}
      {screen.name === 'workout' && (
        <WorkoutScreen workout={screen.workout} ftp={Number(ftp)} state={state} onExit={exit} />
      )}
    </main>
  )
}

function validFtp(value: string) {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 1000
}
