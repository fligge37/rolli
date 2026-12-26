import type { Workout } from '../workouts'
import { powerZone, workoutDuration, zoneColors } from '../workouts'

export function WorkoutProfile({ workout, className = '' }: { workout: Workout; className?: string }) {
  const total = workoutDuration(workout)
  return (
    <span className={'flex ' + className} aria-hidden="true">
      {workout.intervals.map(({ seconds, from, ftp }, index) => (
        <span key={index} style={{
          width: seconds / total * 100 + '%',
          backgroundColor: zoneColors[powerZone(ftp)],
          clipPath: `polygon(0 ${100 - (from ?? ftp) * 100}%, 100% ${100 - ftp * 100}%, 100% 100%, 0 100%)`,
        }} />
      ))}
    </span>
  )
}
