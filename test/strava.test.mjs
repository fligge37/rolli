import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Decoder, Stream } from '@garmin/fitsdk'

test('FIT-Teilen und Strava bleiben unabhängig, auch nach Fehler oder erfolgreichem Upload', async t => {
  const calls = []
  let offline = true
  const plugin = (name, ...methods) => ({ name, methods: methods.map(name => ({ name, rtype: 'promise' })) })
  globalThis.webkit = { messageHandlers: { bridge: {} } }
  globalThis.Capacitor = {
    PluginHeaders: [plugin('Workout', 'shareFit'), plugin('RolliStrava', 'upload', 'manage')],
    async nativePromise(plugin, method, options) {
      calls.push({ plugin, method, options })
      if (method === 'shareFit') return { completed: true }
      if (method === 'manage') return { status: 'connected' }
      if (offline) throw Error('Offline')
      return { status: 'uploaded' }
    },
  }
  t.after(() => { delete globalThis.webkit; delete globalThis.Capacitor })
  const { exportFit, exportStrava, hasStrava } = await import('../src/export.ts')
  assert.equal(hasStrava, true)
  const recording = { startedAt: Date.UTC(2026, 11, 27, 8, 15), periods: [{ start: 0, end: 4 }] }
  const samples = [
    { second: 0, at: 0, watts: 120, bpm: 105, cadence: 80 },
    { second: 1, at: 1, watts: 540, bpm: 135, cadence: 93.5 },
    { second: 2, at: 2, watts: 0, cadence: 0 },
    { second: 3, at: 3, bpm: 132 },
  ]
  assert.equal(await exportFit(recording, samples, false), 'geteilt')
  assert.deepEqual(calls.map(c => c.method), ['shareFit'])
  await assert.rejects(exportStrava(recording, samples, false), /Offline/)
  assert.equal(await exportFit(recording, samples, false), 'geteilt')
  offline = false
  assert.equal((await exportStrava(recording, samples, false)).status, 'uploaded')
  assert.equal(await exportFit(recording, samples, false), 'geteilt')
  assert.deepEqual(calls.map(c => c.method), ['shareFit', 'upload', 'shareFit', 'upload', 'shareFit'])
  const file = calls[0].options
  assert.equal(file.name, 'Rolli-2026-12-27T08-15-00Z.fit')
  const decoder = new Decoder(Stream.fromByteArray(Buffer.from(file.data, 'base64')))
  assert.ok(decoder.checkIntegrity())
  const { messages, errors } = decoder.read()
  assert.deepEqual(errors, [])
  assert.deepEqual(messages.recordMesgs.map(m => m.power), [120, 540, 0, undefined])
  assert.deepEqual(messages.recordMesgs.map(m => m.heartRate), [105, 135, undefined, 132])
  assert.deepEqual(messages.recordMesgs.map(m => m.cadence === undefined ? undefined :
    m.cadence + (m.fractionalCadence ?? 0)), [80, 93.5, 0, undefined])
  calls.forEach(c => assert.deepEqual(c.options, file))
  await exportStrava(recording, samples, true)
  assert.equal(calls.at(-1).method, 'manage')
  assert.equal(calls.at(-1).options?.data, undefined)
  await exportFit(recording, samples, true)
  assert.equal(calls.at(-1).method, 'shareFit')
  assert.match(calls.at(-1).options.name, /^Rolli-Demo-/)
  await assert.rejects(exportStrava(recording, [], false), /Aufzeichnung/)
  assert.equal(calls.length, 7)
})
