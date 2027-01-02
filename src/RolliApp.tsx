import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { bluetooth } from './ble'
import { parseWeight } from './rideMetrics'
import { Home } from './screens/Home'
import { WorkoutScreen } from './screens/WorkoutScreen'
import { WorkoutSelector } from './screens/WorkoutSelector'
import type { Workout } from './workouts'
import { addRide, loadHistory, saveHistory, type FinishedRide, type HistoryEntry } from './history'
import { WorkoutReview } from './screens/WorkoutReview'

type Screen =
  | { name: 'home'; scrollY?: number }
  | { name: 'selector' }
  | { name: 'review'; entry: HistoryEntry; scrollY: number }
  | { name: 'workout'; workout: Workout }

const ftpKey = 'rolli.ftp'
const weightKey = 'rolli.weightKg'

export function RolliApp() {
  const state = useSyncExternalStore(bluetooth.subscribe, bluetooth.getSnapshot)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const [ftp, setFtp] = useState(() => localStorage.getItem(ftpKey) ?? '250')
  const [weight, setWeight] = useState(() => localStorage.getItem(weightKey) ?? '75')
  const weightKg = parseWeight(weight)
  const [history, setHistory] = useState(() => loadHistory(localStorage))
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, screen.name === 'home' ? screen.scrollY ?? 0 : 0)
  }, [screen])

  function navigate(next: Screen) {
    if (screen.name === 'home') void bluetooth.stopScan(true)
    setScreen(next)
  }

  function updateFtp(value: string) {
    setFtp(value)
    if (validFtp(value)) localStorage.setItem(ftpKey, value)
  }

  function updateWeight(value: string) {
    setWeight(value)
    if (parseWeight(value) !== undefined) localStorage.setItem(weightKey, value)
  }

  async function exit(finished?: FinishedRide) {
    if (finished) {
      const updated = addRide(history, finished)
      setHistory(updated)
      try {
        await saveHistory(updated, finished)
      } catch {
        window.alert('Das Workout konnte nicht vollständig auf diesem Gerät gespeichert werden.')
      }
    }
    navigate({ name: 'home' })
  }

  const openWorkout = (workout: Workout) => navigate({ name: 'workout', workout })

  return (
    <main className="focus:outline-none" ref={main} tabIndex={-1}>
      {screen.name === 'home' && (
        <Home state={state} ftp={ftp} history={history} onFtp={updateFtp} ftpValid={validFtp(ftp)}
          weight={weight} onWeight={updateWeight} weightValid={weightKg !== undefined}
          onGenerate={() => navigate({ name: 'selector' })}
          onReview={entry => navigate({ name: 'review', entry, scrollY: window.scrollY })} />
      )}
      {screen.name === 'review' && (
        <WorkoutReview entry={screen.entry} canRepeat={validFtp(ftp) && weightKg !== undefined}
          onBack={() => navigate({ name: 'home', scrollY: screen.scrollY })} onRepeat={() => openWorkout(screen.entry.workout)} />
      )}
      {screen.name === 'selector' && (
        <WorkoutSelector ftp={Number(ftp)} range={state.range} onBack={() => exit()} onWorkout={openWorkout} />
      )}
      {screen.name === 'workout' && weightKg !== undefined && (
        <WorkoutScreen workout={screen.workout} ftp={Number(ftp)} weightKg={weightKg} state={state} onExit={exit} />
      )}
    </main>
  )
}

function validFtp(value: string) {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 1000
}
