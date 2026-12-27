import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getWorkoutSuggestions, hasAppleWorkouts } from '../src/workoutSuggestions.ts'
import { parseApplePlans, parseRequest, toSuggestion } from '../src/suggestionPlan.ts'
import { durationOptions, readinessOptions, workoutDuration } from '../src/workouts.ts'
import { targetWatts } from '../src/ride.ts'

const request = { readiness: 'steady', minutes: 45, goal: 'Ausdauer' }

function profiles() {
  return [0, 6, 10].map(level => ({
    name: 'Profil ' + level, reason: 'Ausdauer', levels: Array(14).fill(level),
  }))
}

test('Ohne native Erweiterung findet keine KI-Anfrage statt', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unerwartete Anfrage') })
  assert.equal(hasAppleWorkouts, false)
  await assert.rejects(getWorkoutSuggestions({ ...request, ftp: 250 }), /iPhone und iPad/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('Tagesform, Dauer und Trainingsziel werden vor der Generierung geprüft', () => {
  for (const bad of [{ readiness: 'super' }, { minutes: 0 }, { minutes: 40 }, { goal: 'x'.repeat(301) }]) {
    assert.throws(() => parseRequest({ ...request, ...bad }))
  }
  assert.deepEqual(parseRequest({ ...request, goal: '  Ausdauer ', extra: true }), request)
})

test('Alle Dauern stimmen auf die Sekunde, identische Blöcke werden zusammengefasst', () => {
  for (const { value } of readinessOptions) {
    for (const minutes of durationOptions) {
      assert.equal(parseRequest({ readiness: value, minutes }).minutes, minutes)
      const data = profiles()
      data[0].levels[0] = 5
      const [plan] = parseApplePlans(data, value)
      const { workout } = toSuggestion(plan, minutes)
      assert.equal(workoutDuration(workout), minutes * 60)
      assert.deepEqual(workout.intervals.map(i => i.seconds), [12, 3, 39, 6].map(n => n * minutes))
      assert.equal(targetWatts(workout, 0, 250), 100)
      assert.equal(targetWatts(workout, minutes * 60, 250), 100)
    }
  }
})

test('Unvollständige, doppelte und ungültige Vorschläge werden abgewiesen', () => {
  for (const change of [
    p => p.pop(), p => p.push(p[0]), p => p[0].levels.pop(),
    p => { p[0].name = ' ' }, p => { p[0].reason = null },
    p => { p[0].name = p[1].name.toUpperCase() },
    p => { p[0].levels = p[1].levels },
    ...[11, -1, 0.5, '5', null].map(value => p => { p[0].levels[0] = value }),
  ]) {
    const data = profiles()
    change(data)
    assert.throws(() => parseApplePlans(data, 'easy'))
  }
})

test('Apple-Stufen halten die FTP-Grenzen der Tagesform ein', () => {
  for (const [readiness, maximum] of [['easy', 62], ['steady', 80], ['hard', 100]]) {
    const plans = parseApplePlans(profiles(), readiness)
    assert.equal(plans[0].ftpPercent[0], 40)
    assert.equal(plans[2].ftpPercent[0], maximum)
  }
})
