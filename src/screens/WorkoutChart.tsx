import { memo, useEffect, useRef, useState } from 'react'
import { formatTime, powerZone, targetAt, workoutDuration, zoneColors } from '../workouts'
import type { Workout } from '../workouts'
import { targetWatts, type Intensity, type Sample } from '../ride'

type ChartProps = {
  workout: Workout
  ftp: number
  changes: Intensity[]
  elapsed: number
  samples: Sample[]
}

const margin = 36

const curves = [
  ['watts', '--color-power'],
  ['bpm', '--color-pulse'],
  ['cadence', '--color-rpm'],
] as const

function draw(canvas: HTMLCanvasElement, { workout, ftp, changes, elapsed, samples }: ChartProps) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width, height } = canvas.getBoundingClientRect()
  const ratio = window.devicePixelRatio || 1
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  ctx.scale(ratio, ratio)

  const total = workoutDuration(workout)
  const left = margin
  const right = width - left
  const top = 7
  const bottom = height - 23
  const peak = Math.max(...workout.intervals.map(i => i.ftp)) * ftp * Math.max(...changes.map(c => c.percent)) / 100
  const maxWatts = Math.max(100, Math.ceil(samples.reduce((max, s) => Math.max(max, s.watts ?? 0), peak) * 1.1 / 25) * 25)
  const minRate = samples.some(s => (s.cadence ?? 40) < 40 || (s.bpm ?? 40) < 40) ? 0 : 40
  const maxRate = Math.ceil(samples.reduce((max, s) => Math.max(max, s.bpm ?? 0, s.cadence ?? 0), 200) / 20) * 20
  const x = (seconds: number) => left + seconds / total * (right - left)
  const y = (watts: number) => bottom - watts / maxWatts * (bottom - top)
  const rateY = (value: number) => bottom - (value - minRate) / (maxRate - minRate) * (bottom - top)

  ctx.font = '11px Roboto, sans-serif'
  ctx.fillStyle = '#909097'
  ctx.strokeStyle = '#303036'
  ctx.textAlign = 'right'
  const step = maxWatts <= 150 ? 50 : maxWatts <= 400 ? 100 : Math.ceil(maxWatts / 400) * 100
  for (let tick = 0; tick < maxWatts; tick += step) {
    ctx.fillText(String(tick), left - 6, y(tick) + 4)
    ctx.beginPath()
    ctx.moveTo(left, y(tick))
    ctx.lineTo(right, y(tick))
    ctx.stroke()
  }
  ctx.textAlign = 'left'
  for (let tick = minRate + 40; tick < maxRate; tick += 40) {
    ctx.fillText(String(tick), right + 6, rateY(tick) + 4)
  }
  ctx.textAlign = 'center'
  ctx.setLineDash([3, 5])
  const minutes = total / 60
  const minuteStep = minutes <= 30 ? 5 : minutes === 45 || minutes === 90 ? 15 : 10
  for (let m = 0; m <= minutes; m += minuteStep) {
    const pos = x(m * 60)
    ctx.fillText(m + '′', pos, bottom + 17)
    ctx.beginPath()
    ctx.moveTo(pos, top)
    ctx.lineTo(pos, bottom)
    ctx.stroke()
  }
  ctx.setLineDash([])

  // Split the planned profile at intensity changes so past targets stay fixed.
  let start = 0
  let change = 0
  for (const interval of workout.intervals) {
    const end = start + interval.seconds
    let from = start
    while (from < end) {
      if (changes[change + 1]?.at <= from) change++
      const until = Math.min(end, changes[change + 1]?.at ?? total)
      const factor = changes[change].percent / 100
      const power = (t: number) => targetAt(interval, (t - start) / interval.seconds) * ftp * factor
      ctx.fillStyle = zoneColors[powerZone(interval.ftp * factor)]
      ctx.beginPath()
      ctx.moveTo(x(from), bottom)
      ctx.lineTo(x(from), y(power(from)))
      ctx.lineTo(x(until), y(power(until)))
      ctx.lineTo(x(until), bottom)
      ctx.fill()
      from = until
    }
    start = end
  }

  ctx.fillStyle = 'rgba(0,0,0,0.68)'
  ctx.fillRect(left, top, x(elapsed) - left, bottom - top)
  const styles = getComputedStyle(canvas)
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const [metric, color] of curves) {
    ctx.strokeStyle = styles.getPropertyValue(color).trim()
    ctx.beginPath()
    let last = -Infinity
    for (const sample of samples) {
      const value = sample[metric]
      if (value === undefined) continue
      const point = metric === 'watts' ? y(Math.max(0, value)) : rateY(value)
      if (sample.at !== last + 1) ctx.moveTo(x(sample.at), point)
      ctx.lineTo(x(sample.at), point)
      last = sample.at
    }
    ctx.stroke()
  }
  ctx.fillStyle = '#fff'
  ctx.fillRect(x(elapsed) - 1, top - 4, 2, bottom - top + 4)
}

export const WorkoutChart = memo(function WorkoutChart(props: ChartProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [cursor, setCursor] = useState<number>()
  const total = workoutDuration(props.workout)
  const sample = cursor === undefined ? undefined : props.samples.find(s => s.at === cursor)

  function inspect(event: React.PointerEvent<HTMLCanvasElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const position = (event.clientX - left - margin) / (width - 2 * margin)
    const end = props.elapsed >= total ? total - 1 : total
    setCursor(position >= 0 && position <= 1 ? Math.min(end, Math.round(position * total)) : undefined)
  }

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const observer = new ResizeObserver(() => draw(element, props))
    observer.observe(element)
    return () => observer.disconnect()
  }, [props])

  return (
    <figure className="relative min-h-0 flex-1">
      <canvas ref={canvas} className="absolute inset-0 size-full cursor-crosshair touch-pan-y" role="img"
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId)
          inspect(event)
        }}
        onPointerMove={inspect}
        onPointerLeave={() => setCursor(undefined)}
        onPointerUp={() => setCursor(undefined)}
        onPointerCancel={() => setCursor(undefined)}
        aria-label="Intervallprofil mit Leistung links, Puls und Trittfrequenz rechts. Die weiße Linie zeigt die aktuelle Zeit. Zum Ablesen der Sollleistung oder Messwerte über das Diagramm ziehen." />
      {cursor !== undefined && (
        <div className="pointer-events-none absolute top-1 bottom-[23px]" style={{ insetInline: margin }}>
          <div className="absolute h-full border-l border-dashed border-white/80" style={{ left: cursor / total * 100 + '%' }} />
        </div>
      )}
      {cursor !== undefined && (
        <figcaption className="pointer-events-none absolute inset-x-0 -top-4 flex justify-center gap-3 text-xs tabular-nums">
          <span>{formatTime(cursor)}</span>
          {sample ? (
            <>
              <span className="text-power">{sample.watts ?? '–'} Watt</span>
              <span className="text-pulse">{sample.bpm ?? '–'} Puls</span>
              <span className="text-rpm">{sample.cadence ?? '–'} RPM</span>
            </>
          ) : (
            <span className="text-power">Soll {targetWatts(props.workout, cursor, props.ftp, props.changes)} Watt</span>
          )}
        </figcaption>
      )}
    </figure>
  )
})
