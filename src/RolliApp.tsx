import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { bluetooth } from './ble'
import { Home } from './screens/Home'
import { WorkoutScreen } from './screens/WorkoutScreen'
import { WorkoutSelector } from './screens/WorkoutSelector'
import { rememberPlan, type Workout } from './workouts'

type Screen =
  | { name: 'home' }
  | { name: 'selector' }
  | { name: 'workout'; workout: Workout }

const ftpKey = 'rolli.ftp'
const plansKey = 'rolli.plans'

function loadPlans(): Workout[] {
  try {
    const saved = localStorage.getItem(plansKey)
    const plans = saved ? JSON.parse(saved) : JSON.parse(localStorage.getItem('rolli.history') ?? '[]')
      .map((ride: { workout: Workout }) => ride.workout)
    return plans.reduceRight(rememberPlan, [])
  } catch {
    return []
  }
}

export function RolliApp() {
  const state = useSyncExternalStore(bluetooth.subscribe, bluetooth.getSnapshot)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const [ftp, setFtp] = useState(() => localStorage.getItem(ftpKey) ?? '250')
  const [plans, setPlans] = useState(loadPlans)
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

  function exit(workout?: Workout) {
    if (workout) {
      const updated = rememberPlan(plans, workout)
      setPlans(updated)
      try {
        localStorage.setItem(plansKey, JSON.stringify(updated))
      } catch {
        window.alert('Der Plan bleibt nur bis zum Schließen der App verfügbar.')
      }
    }
    navigate({ name: 'home' })
  }

  const openWorkout = (workout: Workout) => navigate({ name: 'workout', workout })

  return (
    <main className="mx-auto max-w-[1194px] focus:outline-none" ref={main} tabIndex={-1}>
      {screen.name === 'home' && (
        <Home state={state} ftp={ftp} plans={plans} onFtp={updateFtp} ftpValid={validFtp(ftp)}
          onGenerate={() => navigate({ name: 'selector' })} onWorkout={openWorkout} />
      )}
      {screen.name === 'selector' && (
        <WorkoutSelector ftp={Number(ftp)} range={state.range} onBack={() => exit()} onWorkout={openWorkout} />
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
