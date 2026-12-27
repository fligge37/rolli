import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import { workoutApi, path } from '../server/api.ts'
import { getWorkoutSuggestions } from '../src/workoutSuggestions.ts'
import { parsePlans, parseRequest, toSuggestion } from '../src/suggestionPlan.ts'
import { readinessOptions, workoutDuration } from '../src/workouts.ts'
import { targetWatts } from '../src/ride.ts'

const request = { readiness: 'steady', minutes: 45, goal: 'Ausdauer' }

function plans() {
  return [58, 60, 62].map(p => ({
    name: 'Runde ' + p, reason: 'Gleichmäßig rollen', ftpPercent: Array(14).fill(p),
  }))
}

// HTTP-Handler ohne Netzwerk oder echten Schlüssel testen.
async function post(body, key = 'test-key') {
  const req = Object.assign(Readable.from([JSON.stringify(body)]), {
    method: 'POST', url: path, headers: { 'content-type': 'application/json' },
  })
  const res = Object.assign(new EventEmitter(), {
    writeHead(status) { this.status = status },
    end(json) { this.body = JSON.parse(json) },
  })
  await workoutApi(key)(req, res)
  return Response.json(res.body, { status: res.status })
}

test('Eine Anfrage liefert drei geprüfte Pläne ohne FTP, Trainerdaten oder Schlüssel im Client-Payload', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const body = JSON.parse(opts.body)
    calls.push({ url, body, headers: opts.headers })
    if (url === path) return post(body)
    return Response.json({
      status: 'completed',
      output: [{ type: 'reasoning' }, { type: 'message', content: [
        { type: 'output_text', text: JSON.stringify({ suggestions: plans() }) },
      ] }],
    })
  })
  const suggestions = await getWorkoutSuggestions({ ...request, ftp: 250, range: { min: 50, max: 300, step: 5 } })
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0].body, request)
  assert.equal(calls[0].headers.Authorization, undefined)
  assert.equal(calls[1].url, 'https://api.openai.com/v1/responses')
  assert.equal(calls[1].headers.Authorization, 'Bearer test-key')
  assert.deepEqual(JSON.parse(calls[1].body.input), { ...request, blockSeconds: 135 })
  assert.equal(calls[1].body.store, false)
  const schema = calls[1].body.text.format.schema.properties.suggestions
  assert.equal(schema.minItems, 3)
  assert.equal(schema.maxItems, 3)
  assert.equal(suggestions.length, 3)
  assert.equal(suggestions[1].reason, 'Gleichmäßig rollen')
  assert.equal(targetWatts(suggestions[1].workout, 540, 250), 150)
})

test('Alle Dauern stimmen auf die Sekunde, identische Blöcke werden zusammengefasst', () => {
  for (const { value } of readinessOptions) {
    for (const minutes of [20, 30, 45, 60, 90]) {
      assert.equal(parseRequest({ readiness: value, minutes }).minutes, minutes)
      const profiles = plans()
      profiles[0].ftpPercent[0] = 50
      const [plan] = parsePlans(profiles, value)
      const { workout } = toSuggestion(plan, minutes)
      assert.equal(workoutDuration(workout), minutes * 60)
      assert.deepEqual(workout.intervals.map(i => i.seconds), [12, 3, 39, 6].map(n => n * minutes))
      assert.equal(targetWatts(workout, 0, 250), 100)
      assert.equal(targetWatts(workout, minutes * 60, 250), 100)
    }
  }
})

test('Fehler bei Eingaben oder fehlendem Schlüssel lösen keinen OpenAI-Aufruf aus', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unerwartete Anfrage') })
  for (const bad of [{ readiness: 'super' }, { minutes: 0 }, { minutes: 40 }, { goal: 'x'.repeat(301) }]) {
    assert.equal((await post({ ...request, ...bad })).status, 400)
  }
  assert.equal((await post(request, '')).status, 503)
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual(parseRequest({ ...request, goal: '  Ausdauer ', extra: true }), request)
})

test('Unvollständige, doppelte und zu intensive Profile werden abgewiesen', async t => {
  for (const change of [
    p => p.pop(), p => p.push(p[0]), p => p[0].ftpPercent.pop(),
    p => { p[0].name = ' ' }, p => { p[0].reason = null },
    p => { p[0].ftpPercent = p[1].ftpPercent },
    ...[39, 63, 55.5, '50'].map(value => p => { p[0].ftpPercent[0] = value }),
  ]) {
    const profiles = plans()
    change(profiles)
    assert.throws(() => parsePlans(profiles, 'easy'))
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    status: 'incomplete', output: [{ type: 'message', content: [{ type: 'refusal' }] }],
  }))
  assert.equal((await post(request)).status, 502)
})

test('Die App prüft Antworten und die Wattgrenzen der verbundenen Rolle erneut', async t => {
  const suggestions = plans()
  t.mock.method(globalThis, 'fetch', async () => Response.json({ suggestions }))
  await assert.rejects(getWorkoutSuggestions({ ...request, ftp: 250, range: { min: 110, max: 300, step: 1 } }), /Leistungsbereich/)
  suggestions[1].ftpPercent[0] = 90
  await assert.rejects(getWorkoutSuggestions({ ...request, ftp: 250 }), /gültigen/)
})
