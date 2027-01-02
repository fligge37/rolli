import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { encodeFit } from '../src/fit.ts'
import { summarizeRide } from '../src/history.ts'
import { Recording, recordSample, activeSeconds } from '../src/recording.ts'
import { makeWorkout } from '../src/workouts.ts'

const workout = makeWorkout('hard', 20)
const start = Date.UTC(2026, 11, 26, 13, 30)
const changes = [{ at: 0, percent: 100 }, { at: 240, percent: 110 }]
const samples = []
for (const [at, second, watts] of [[0, 0, 120], [1, 1, 180], [240, 12, 0]]) {
  samples.push(recordSample({ at, second, watts, bpm: 105, cadence: 80 }, second, 75, samples.at(-1)))
}

function draft(startedAt = start) {
  const recording = { startedAt, periods: [{ start: 0, end: 2 }, { start: 12, end: 13 }], samples }
  return { workout, recording, position: 241, ftp: 250, weightKg: 75, demo: false, changes, ergEnabled: false }
}

function finish({ recording, ftp, demo }) {
  const ride = summarizeRide(workout, recording, samples, ftp, changes, demo)
  return { workout, ride, recording }
}

async function database(t, legacy = []) {
  globalThis.indexedDB = new IDBFactory()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: key => key === 'rolli.rides' ? JSON.stringify(legacy) : null },
  })
  // Each test opens its own connection.
  return import('../src/storage.ts?' + encodeURIComponent(t.name))
}

test('Zwischenstand schließt nur die Kopie der laufenden Zeitspanne, Neustart zählt als Pause', t => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.method(Date, 'now', () => start + now)
  const live = new Recording()
  live.start()
  assert.equal(live.snapshot([]), undefined)
  now = 1500
  const checkpoint = live.snapshot(samples.slice(0, 2))
  assert.deepEqual(checkpoint.periods, [{ start: 0, end: 2 }])
  assert.deepEqual(live.periods, [])
  now = 3000
  live.pause(samples[1])
  assert.deepEqual(live.periods, [{ start: 0, end: 3 }])

  now = 12000
  const restored = new Recording(checkpoint)
  assert.equal(restored.startedAt, start)
  now = 15000
  restored.start()
  assert.equal(restored.second(), 15)
  restored.pause({ second: 15 })
  assert.deepEqual(restored.periods, [{ start: 0, end: 2 }, { start: 15, end: 16 }])
  assert.equal(activeSeconds(restored.periods), 3)
  assert.deepEqual(checkpoint.periods, [{ start: 0, end: 2 }])
})

test('Upgrade behält alte Diagramme und ergänzt den Verlauf um vollständige FIT-Daten', async t => {
  const old = [{ workout, ride: { startedAt: 1 } }]
  const store = await database(t, old)
  const chart = [{ at: 0, watts: 100 }]
  await new Promise((resolve, reject) => {
    const req = indexedDB.open('rolli.charts', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('charts').put(chart, 1)
    req.onsuccess = () => { req.result.close(); resolve() }
    req.onerror = () => reject(req.error)
  })
  assert.deepEqual((await store.loadLibrary()).history, old)
  const attempt = draft()
  await store.saveDraft(attempt)
  assert.deepEqual((await store.loadLibrary()).drafts, [attempt])
  const finished = finish(attempt)
  await Promise.all([store.saveDraft(attempt), store.saveHistory(finished)])
  const history = await store.saveHistory(finished)
  assert.deepEqual(history, [{ workout, ride: finished.ride }, ...old])
  assert.deepEqual(await store.loadLibrary(), { history, drafts: [] })
  assert.deepEqual(await store.loadRide(1), { chart })
  const result = await store.loadRide(start)
  assert.deepEqual(result.chart.map(s => s.watts), [120, 150, 0])
  assert.deepEqual(result.recording, attempt.recording)
  assert.deepEqual(encodeFit(start, result.recording.periods, result.recording.samples, false),
    encodeFit(start, attempt.recording.periods, samples, false))
})

test('Verspätete Sicherungen aus einem zweiten Tab öffnen archivierte Fahrten nicht erneut', async t => {
  const store = await database(t)
  const attempt = draft()
  await store.saveHistory(finish(attempt))
  await store.saveDraft(attempt)
  assert.deepEqual((await store.loadLibrary()).drafts, [])
  assert.deepEqual((await store.loadRide(start)).recording, attempt.recording)
})

test('Ein Transaktionsabbruch beim Archivieren erhält den Zwischenstand', async t => {
  const store = await database(t)
  const attempt = draft()
  await store.saveDraft(attempt)
  const remove = IDBObjectStore.prototype.delete
  t.mock.method(IDBObjectStore.prototype, 'delete', function (key) {
    const request = remove.call(this, key)
    request.onsuccess = () => this.transaction.abort()
    return request
  })
  await assert.rejects(store.saveHistory(finish(attempt)))
  assert.deepEqual(await store.loadLibrary(), { history: [], drafts: [attempt] })
  assert.deepEqual(await store.loadRide(start), { chart: [] })
})

test('Verwerfen und die Grenze von 30 Fahrten betreffen nur die jeweiligen Daten', async t => {
  const store = await database(t)
  await store.saveDraft(draft())
  await store.saveDraft(draft(start + 1))
  await store.discardDraft(start + 1)
  for (let id = 1; id <= 31; id++) await store.saveHistory(finish(draft(id)))
  const library = await store.loadLibrary()
  assert.equal(library.history.length, 30)
  assert.deepEqual(library.drafts, [draft()])
  assert.deepEqual(await store.loadRide(1), { chart: [] })
  assert.deepEqual((await store.loadRide(2)).recording, draft(2).recording)
})
