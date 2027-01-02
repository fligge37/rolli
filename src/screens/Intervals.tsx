import { useEffect, useRef } from 'react'
import type { Intensity } from '../ride'
import { formatTime, intervalLabel, powerZone, zoneColors, type Workout } from '../workouts'

export function Intervals({ workout, index, ftp, changes, elapsed }: {
  workout: Workout
  index?: number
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
