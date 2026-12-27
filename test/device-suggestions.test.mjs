import { test } from 'node:test'
import assert from 'node:assert/strict'

// Capacitor erkennt iOS anhand der WebKit-Bridge. Das native Plugin selbst läuft nur auf dem Gerät.
test('iPhone und iPad verwenden das native Plugin ohne Rolli-Server und ohne Schlüssel in JS', async t => {
  const calls = []
  globalThis.webkit = { messageHandlers: { bridge: {} } }
  globalThis.Capacitor = {
    PluginHeaders: [{
      name: 'RolliOpenAI',
      methods: ['manageKey', 'generate', 'cancel'].map(name => ({ name, rtype: 'promise' })),
    }],
    async nativePromise(plugin, method, options) {
      calls.push({ plugin, method, options })
      if (method === 'manageKey') return { action: 'deleted' }
      if (method === 'cancel') return
      const suggestions = [65, 70, 75].map(p => ({
        name: 'Runde ' + p, reason: 'Grundlage', ftpPercent: Array(14).fill(p),
      }))
      const content = [{ type: 'output_text', text: JSON.stringify({ suggestions }) }]
      return { response: JSON.stringify({ status: 'completed', output: [{ type: 'message', content }] }) }
    },
  }
  t.after(() => {
    delete globalThis.webkit
    delete globalThis.Capacitor
  })
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unerwarteter Web-Aufruf') })
  const { getWorkoutSuggestions, manageDeviceKey, usesDeviceKey } = await import('../src/workoutSuggestions.ts')
  assert.equal(usesDeviceKey, true)
  const options = { ftp: 250, readiness: 'steady', minutes: 30 }
  const plans = await getWorkoutSuggestions(options)
  assert.equal(plans.length, 3)
  assert.equal(plans[1].workout.intervals[1].ftp, 0.7)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].plugin, 'RolliOpenAI')
  assert.equal(calls[0].method, 'generate')
  assert.deepEqual(Object.keys(calls[0].options).sort(), ['body', 'id'])
  const body = JSON.parse(calls[0].options.body)
  assert.equal(body.store, false)
  assert.deepEqual(JSON.parse(body.input), { readiness: 'steady', minutes: 30, blockSeconds: 90 })
  assert.match(await manageDeviceKey(), /entfernt/)
  const controller = new AbortController()
  const pending = getWorkoutSuggestions(options, controller.signal)
  controller.abort()
  await pending
  assert.equal(calls[3].method, 'cancel')
  assert.equal(calls[3].options.id, calls[2].options.id)
  assert.equal(fetch.mock.callCount(), 0)
})
