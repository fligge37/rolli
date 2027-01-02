import { test } from 'node:test'
import assert from 'node:assert/strict'
import { threeSecondAverages } from '../src/recording.ts'
import { average, demoSample, sampleAt, targetWatts } from '../src/ride.ts'
import { durationOptions, intervalAt, makeWorkout, powerZone, readinessOptions, workoutDuration } from '../src/workouts.ts'

test('Alle Pläne haben die gewählte Dauer und wechseln genau an der Intervallgrenze', () => {
  for (const { value } of readinessOptions) {
    for (const minutes of durationOptions) {
      const plan = makeWorkout(value, minutes)
      assert.equal(workoutDuration(plan), 60 * minutes)
      let at = 0
      plan.intervals.forEach((interval, i) => {
        assert.equal(intervalAt(plan, at).index, i)
        at += interval.seconds
        assert.equal(intervalAt(plan, at - 1).index, i)
      })
    }
  }
})

test('Rampen, Intensität und Zonen verwenden die FTP', () => {
  const plan = makeWorkout('hard', 20)
  assert.equal(targetWatts(plan, 0, 250), 100)
  assert.equal(targetWatts(plan, 120, 250), 120)
  assert.equal(targetWatts(plan, 360, 250), 225)
  assert.equal(targetWatts(plan, 360, 250 * 1.05), 236)
  assert.equal(targetWatts(plan, 1200, 250), 100)
  assert.equal(powerZone(225 / 250), 3)
  assert.equal(powerZone(236 / 250), 4)
})

test('Die Sollleistung folgt der zum gewählten Zeitpunkt gültigen Intensität', () => {
  const plan = makeWorkout('hard', 20)
  const changes = [{ at: 0, percent: 105 }, { at: 360, percent: 90 }]
  assert.equal(targetWatts(plan, 0, 250, changes), 105)
  assert.equal(targetWatts(plan, 120, 250, changes), 126)
  assert.equal(targetWatts(plan, 359, 250, changes), 163)
  assert.equal(targetWatts(plan, 360, 250, changes), 203)
  assert.equal(targetWatts(plan, 1200, 250, changes), 90)
})

test('Rolle und Puls liefern unabhängig voneinander frische Werte oder Lücken', () => {
  const at = Date.now()
  const bike = { at, values: { watts: 203, cadence: 91.5 } }
  const heartRate = { at, status: 'live', value: 160 }
  assert.deepEqual(sampleAt({ bike, heartRate }, 1), { at: 1, watts: 203, cadence: 91.5, bpm: 160 })
  const staleBike = sampleAt({ bike: { ...bike, at: at - 3000 }, heartRate }, 4)
  assert.deepEqual(staleBike, { at: 4, watts: undefined, cadence: undefined, bpm: 160 })
  assert.equal(sampleAt({ bike, heartRate: { ...heartRate, at: at - 3000 } }, 5).bpm, undefined)
  assert.equal(sampleAt({ heartRate: { ...heartRate, status: 'no-contact' } }, 6).bpm, undefined)
  assert.equal(sampleAt({}, 7).cadence, undefined)
  assert.ok(demoSample(7, 150).cadence > 0)
})

test('Durchschnitte berücksichtigen Nullwerte, aber keine Ausfälle oder übersprungenen Sekunden', () => {
  const samples = [{ at: 1, watts: 100 }, { at: 2, watts: 0 }, { at: 3 }, { at: 600, watts: 230 }]
  assert.equal(average(samples, 'watts'), 110)
  assert.equal(average(samples, 'watts', 600), 230)
  assert.equal(average(samples, 'bpm'), undefined)
})

test('Das Diagramm mittelt die letzten drei Sekunden und lässt die Live-Werte unverändert', () => {
  const samples = [
    { at: 0, second: 0, watts: 300, bpm: 120, cadence: 80 },
    { at: 1, second: 1, watts: 150, bpm: 125, cadence: 90.5 },
    { at: 2, second: 2, watts: 210, bpm: 130, cadence: 91 },
    { at: 3, second: 3, watts: 0, bpm: 134, cadence: 0 },
  ]
  assert.deepEqual(threeSecondAverages([]), [])
  assert.deepEqual(threeSecondAverages(samples), [
    { at: 0, watts: 300, bpm: 120, cadence: 80 },
    { at: 1, watts: 225, bpm: 123, cadence: 85 },
    { at: 2, watts: 220, bpm: 125, cadence: 87 },
    { at: 3, watts: 120, bpm: 130, cadence: 61 },
  ])
  assert.deepEqual(samples.at(-1), { at: 3, second: 3, watts: 0, bpm: 134, cadence: 0 })
})

test('Das Zeitfenster folgt der Aufnahmezeit und erhält Lücken im Diagramm', () => {
  const samples = [
    { at: 0, second: 0, watts: 300, bpm: 120, cadence: 80 },
    { at: 1, second: 3, watts: 100, bpm: 130, cadence: 90 },
    { at: 2, second: 4, watts: 200, cadence: 95 },
    { at: 240, second: 5, bpm: 140 },
  ]
  const chart = threeSecondAverages(samples)
  assert.deepEqual(chart[1], { at: 1, watts: 100, bpm: 130, cadence: 90 })
  assert.deepEqual(chart[2], { at: 2, watts: 150, bpm: undefined, cadence: 93 })
  assert.deepEqual(chart[3], { at: 240, watts: undefined, bpm: 135, cadence: undefined })
})
