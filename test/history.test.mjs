import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addRide, loadHistory, summarizeRide } from '../src/history.ts'
import { recordSample } from '../src/recording.ts'
import { makeWorkout } from '../src/workouts.ts'

const workout = makeWorkout('hard', 20)
const changes = [{ at: 0, percent: 100 }, { at: 400, percent: 110 }]
const recording = {
  startedAt: Date.UTC(2027, 0, 2, 8),
  periods: [{ start: 0, end: 2 }, { start: 12, end: 14 }],
}

test('Rückschau trennt aktive Zeit und Planposition und verwendet die aufgezeichneten Ergebnisse', () => {
  const samples = []
  for (const [at, second, watts, bpm, cadence] of [[0, 0, 100, 110, 82], [1, 1, 0, 130, 0], [400, 12, 400, 150, 98], [401, 13]]) {
    samples.push(recordSample({ at, watts, bpm, cadence }, second, 75, samples.at(-1)))
  }
  const ride = summarizeRide(workout, recording, samples, 250, changes, true)
  assert.deepEqual(ride, {
    startedAt: recording.startedAt, seconds: 4, elapsed: 402, demo: true, ftp: 250, changes,
    watts: 167, peakWatts: 400, bpm: 130, cadence: 60, intervals: 2,
    distance: samples[2].metrics.distance, kcal: 1,
  })
})

test('Kein Eintrag ohne Aufnahme, keine erfundenen Watt, km oder kcal bei reinem Puls', () => {
  assert.equal(summarizeRide(workout, recording, [], 250, changes, true), undefined)
  const ride = summarizeRide(workout, recording, [{ at: 0, second: 0, bpm: 130 }], 250, changes, false)
  assert.equal(ride.bpm, 130)
  for (const metric of ['watts', 'peakWatts', 'cadence', 'distance', 'kcal']) assert.equal(ride[metric], undefined)
})

test('Alte Pläne bleiben verfügbar und wiederholte Fahrten bleiben getrennt', () => {
  const other = makeWorkout('easy', 45)
  const read = data => loadHistory({ getItem: key => data[key] && JSON.stringify(data[key]) })
  const legacy = read({ 'rolli.history': [{ workout }, { workout: other }] })
  const plans = read({ 'rolli.plans': [workout, other] })
  assert.deepEqual(legacy, plans)
  assert.deepEqual(plans, [{ workout }, { workout: other }])
  const first = addRide(plans, { workout, ride: { startedAt: 1 }, chart: [{ at: 0 }] })
  const second = addRide(first, { workout, ride: { startedAt: 2 }, chart: [] })
  assert.deepEqual(second, [{ workout, ride: { startedAt: 2 } }, { workout, ride: { startedAt: 1 } }, { workout: other }])
  assert.deepEqual(read({ 'rolli.rides': second, 'rolli.plans': [workout] }), second)
})

test('Der Verlauf behält die letzten 30 Fahrten in umgekehrter Reihenfolge', () => {
  let history = []
  for (let startedAt = 1; startedAt <= 32; startedAt++) {
    history = addRide(history, { workout, ride: { startedAt }, chart: [] })
  }
  assert.equal(history.length, 30)
  assert.equal(history[0].ride.startedAt, 32)
  assert.equal(history.at(-1).ride.startedAt, 3)
})
