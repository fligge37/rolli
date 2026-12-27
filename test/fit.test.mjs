import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Decoder, Stream } from '@garmin/fitsdk'
import { encodeFit } from '../src/fit.ts'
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
  assert.deepEqual(data.recordMesgs.map(m => m.cadence), [81, 0, undefined, undefined])
  assert.deepEqual(data.recordMesgs.map(m => m.heartRate), [105, undefined, 120, undefined])
})

test('Eine Stunde Demo lässt sich als vollständige FIT-Datei lesen', () => {
  const samples = Array.from({ length: 3600 }, (_, second) => ({ second, at: second, watts: 150, bpm: 110 }))
  const data = decode(encodeFit(start, [{ start: 0, end: 3600 }], samples, true))
  assert.equal(data.recordMesgs.length, 3600)
  assert.equal(data.fileIdMesgs[0].productName, 'Rolli Demo')
  assert.equal(data.sessionMesgs[0].totalTimerTime, 3600)
})

test('Wiederholen sortiert den Plan nach vorne und behält unterschiedliche Dauern', () => {
  const short = makeWorkout('easy', 20)
  const long = makeWorkout('easy', 60)
  assert.deepEqual(rememberPlan([long, short], makeWorkout('easy', 20)), [short, long])
})
