import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Decoder, Stream } from '@garmin/fitsdk'
import { encodeFit } from '../src/fit.ts'
import { recordSample } from '../src/recording.ts'
import { makeWorkout, rememberPlan } from '../src/workouts.ts'

const start = Date.UTC(2026, 11, 26, 13, 30)
function decode(bytes) {
  const decoder = new Decoder(Stream.fromByteArray(bytes))
  assert.equal(decoder.checkIntegrity(), true)
  const { errors, messages } = decoder.read()
  assert.deepEqual(errors, [])
  return messages
}

test('FIT enthält echte Zeitstempel, Pausen und Messlücken, keine übersprungenen Plansekunden', () => {
  const periods = [{ start: 0, end: 2 }, { start: 12, end: 14 }]
  const samples = [
    { at: 0, second: 0, watts: 120, bpm: 105, cadence: 80.5 },
    { at: 1, second: 1, watts: 0, cadence: 0 },
    { at: 240, second: 12, bpm: 120 },
    { at: 241, second: 13, watts: 150 },
  ]
  const data = decode(encodeFit(start, periods, samples, false))
  assert.equal(data.fileIdMesgs[0].type, 'activity')
  assert.equal(data.fileIdMesgs[0].productName, 'Rolli')
  assert.equal(data.sessionMesgs[0].sport, 'cycling')
  assert.equal(data.sessionMesgs[0].subSport, 'indoorCycling')
  assert.equal(data.activityMesgs[0].totalTimerTime, 4)
  assert.equal(data.sessionMesgs[0].totalElapsedTime, 14)
  assert.equal(data.lapMesgs[0].avgPower, 90)
  assert.deepEqual(data.eventMesgs.map(m => m.eventType), ['start', 'stopAll', 'start', 'stopAll'])
  assert.deepEqual(data.recordMesgs.map(m => (m.timestamp - start) / 1000), [0, 1, 12, 13])
  assert.deepEqual(data.recordMesgs.map(m => m.power), [120, 0, undefined, 150])
  assert.deepEqual(data.recordMesgs.map(m => m.cadence), [80, 0, undefined, undefined])
  assert.deepEqual(data.recordMesgs.map(m => m.fractionalCadence), [0.5, 0, undefined, undefined])
  assert.deepEqual(data.recordMesgs.map(m => m.heartRate), [105, undefined, 120, undefined])
})

test('FIT unterscheidet negative, nicht darstellbare Leistung von gemessenen null Watt', () => {
  const samples = [-3, 0, 400].map((watts, second) => ({ second, at: second, watts }))
  const data = decode(encodeFit(start, [{ start: 0, end: 3 }], samples, false))
  assert.deepEqual(data.recordMesgs.map(m => m.power), [undefined, 0, 400])
  assert.equal(data.sessionMesgs[0].avgPower, 200)
})

test('Eine Stunde Demo lässt sich als vollständige FIT-Datei lesen', () => {
  const samples = []
  for (let second = 0; second < 3600; second++) {
    samples.push(recordSample({ at: second, watts: 150, bpm: 110 }, second, 75, samples.at(-1)))
  }
  const data = decode(encodeFit(start, [{ start: 0, end: 3600 }], samples, true))
  assert.equal(data.recordMesgs.length, 3600)
  assert.equal(data.fileIdMesgs[0].productName, 'Rolli Demo')
  assert.equal(data.sessionMesgs[0].totalTimerTime, 3600)
  const { distance, speed } = samples.at(-1).metrics
  const last = data.recordMesgs.at(-1)
  assert.ok(Math.abs(last.distance - distance) < 0.01)
  assert.ok(Math.abs(last.speed - speed) < 0.001)
  assert.equal(last.calories, 540)
  for (const summary of [data.sessionMesgs[0], data.lapMesgs[0]]) {
    assert.equal(summary.totalDistance, last.distance)
    assert.equal(summary.totalCalories, last.calories)
    assert.ok(Math.abs(summary.avgSpeed - distance / 3600) < 0.001)
  }
})

test('FIT lässt bei reinem Puls die geschätzten Werte weg', () => {
  const sample = recordSample({ at: 0, bpm: 110 }, 0, 75)
  const data = decode(encodeFit(start, [{ start: 0, end: 1 }], [sample], false))
  assert.equal(data.recordMesgs[0].speed, undefined)
  assert.equal(data.sessionMesgs[0].totalDistance, undefined)
  assert.equal(data.sessionMesgs[0].totalCalories, undefined)
})

test('Wiederholen sortiert den Plan nach vorne und behält unterschiedliche Dauern', () => {
  const short = makeWorkout('easy', 20)
  const long = makeWorkout('easy', 60)
  assert.deepEqual(rememberPlan([long, short], makeWorkout('easy', 20)), [short, long])
})
