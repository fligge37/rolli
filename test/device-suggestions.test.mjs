import { test } from 'node:test'
import assert from 'node:assert/strict'

// Capacitor erkennt iOS anhand der WebKit-Bridge. Das Modell selbst läuft auf dem Gerät.
test('Alle drei Vorschläge kommen in einem Aufruf vom Gerät, ohne Netzwerkanfrage', async t => {
  const calls = []
  let available = true
  globalThis.webkit = { messageHandlers: { bridge: {} } }
  globalThis.Capacitor = {
    PluginHeaders: [{
      name: 'RolliAppleWorkouts',
      methods: ['generate', 'cancel'].map(name => ({ name, rtype: 'promise' })),
    }],
    async nativePromise(plugin, method, options) {
      calls.push({ plugin, method, options })
      if (method === 'cancel') return
      if (!available) throw new Error('Apple Intelligence ist deaktiviert.')
      return { suggestions: [0, 5, 10].map(level => ({
        name: 'Profil ' + level, reason: 'Grundlage', levels: Array(14).fill(level),
      })) }
    },
  }
  t.after(() => {
    delete globalThis.webkit
    delete globalThis.Capacitor
  })
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unerwarteter Web-Aufruf') })
  const { fitsPowerRange, getWorkoutSuggestions, hasAppleWorkouts } = await import('../src/workoutSuggestions.ts')
  assert.equal(hasAppleWorkouts, true)
  const options = { ftp: 250, readiness: 'steady', minutes: 30, goal: 'Anstiege' }
  const local = await getWorkoutSuggestions(options)
  assert.deepEqual(local.map(p => p.workout.intervals[1].ftp), [0.4, 0.6, 0.8])
  const range = { min: 90, max: 210, step: 1 }
  const compatible = ftp => local.map(({ workout }) => fitsPowerRange(workout, ftp, range))
  assert.deepEqual(compatible(250), [true, true, true])
  assert.deepEqual(compatible(300), [true, true, false])
  assert.deepEqual(compatible(200), [false, false, false])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].plugin, 'RolliAppleWorkouts')
  assert.deepEqual(calls[0].options, { id: calls[0].options.id, readiness: 'steady', minutes: 30, goal: 'Anstiege' })

  available = false
  await assert.rejects(getWorkoutSuggestions(options), /deaktiviert/)
  assert.equal(calls.length, 2)
  available = true
  const stop = new AbortController()
  const running = getWorkoutSuggestions(options, stop.signal)
  stop.abort()
  await assert.rejects(running, /abgebrochen/)
  assert.equal(calls[3].method, 'cancel')
  assert.equal(calls[3].options.id, calls[2].options.id)

  await assert.rejects(getWorkoutSuggestions({ ...options, range: { min: 110, max: 300, step: 1 } }), /Leistungsbereich/)
  assert.equal(fetch.mock.callCount(), 0)
})
