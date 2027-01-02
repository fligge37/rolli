import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recordSample } from '../src/recording.ts'
import { calories, parseWeight } from '../src/rideMetrics.ts'

test('Gewicht akzeptiert Kilogramm mit Komma oder Punkt und prüft den Bereich', () => {
  for (const input of ['75,5', '75.5']) assert.equal(parseWeight(input), 75.5)
  assert.equal(parseWeight('20'), 20)
  assert.equal(parseWeight('300'), 300)
  for (const input of ['', '0', '19.9', '300,1', '80,22', '8e1', '90kg']) {
    assert.equal(parseWeight(input), undefined)
  }
})

test('Eine Stunde bei 200 W liefert rund 34 km und 720 kcal, Gewicht beeinflusst nur die Fahrt', () => {
  function ride(weightKg) {
    let last
    for (let second = 0; second < 3600; second++) {
      last = recordSample({ at: second, watts: 200 }, second, weightKg, last)
    }
    return last.metrics
  }
  const normal = ride(75)
  const heavy = ride(95)
  assert.ok(normal.distance > 33000 && normal.distance < 35000)
  assert.ok(normal.speed * 3.6 > 33 && normal.speed * 3.6 < 35)
  assert.ok(heavy.distance < normal.distance)
  assert.equal(calories(normal), 720)
  assert.equal(calories(heavy), 720)
})

test('Ausrollen bei 0 Watt unterscheidet sich von fehlender Leistung', () => {
  assert.equal(recordSample({ at: 0, bpm: 120 }, 0, 75).metrics, undefined)
  const first = recordSample({ at: 0, watts: 200 }, 0, 75)
  const coast = recordSample({ at: 1, watts: 0 }, 1, 75, first)
  assert.ok(coast.metrics.speed < first.metrics.speed)
  assert.ok(coast.metrics.distance > first.metrics.distance)
  assert.equal(coast.metrics.joules, first.metrics.joules)
  const lost = recordSample({ at: 2 }, 2, 75, coast)
  assert.deepEqual(lost.metrics, { ...coast.metrics, speed: undefined })
  const restart = recordSample({ at: 3, watts: -3 }, 3, 75, lost)
  assert.deepEqual(restart.metrics, { ...coast.metrics, speed: 0 })
})

test('Plansprünge und Pausen fügen keine Arbeit oder Wegstrecke hinzu', () => {
  const first = recordSample({ at: 0, watts: 250 }, 0, 75)
  const next = recordSample({ at: 1, watts: 250 }, 1, 75, first)
  const skip = recordSample({ at: 600, watts: 250 }, 1, 75, first)
  assert.deepEqual(skip.metrics, next.metrics)
  const resume = recordSample({ at: 601, watts: 0 }, 70, 75, skip)
  assert.deepEqual(resume.metrics, { ...skip.metrics, speed: 0 })
  assert.equal(calories(resume.metrics), 1)
})
