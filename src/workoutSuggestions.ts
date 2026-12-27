import { Capacitor, registerPlugin } from '@capacitor/core'
import { openAIRequest, readOpenAIResponse } from './openai.ts'
import { ergWatts } from './ble/erg.ts'
import type { PowerRange } from './ble/protocol.ts'
import { parsePlans, parseRequest, toSuggestion, type SuggestionRequest } from './suggestionPlan.ts'

type Options = SuggestionRequest & { ftp: number; range?: PowerRange }

const endpoint = import.meta.env?.VITE_WORKOUT_API_URL
export const usesDeviceKey = Capacitor.getPlatform() === 'ios' && !endpoint

const native = registerPlugin<{
  manageKey(): Promise<{ action: 'saved' | 'deleted' | 'cancelled' }>
  generate(options: { id: string; body: string }): Promise<{ response: string }>
  cancel(options: { id: string }): Promise<void>
}>('RolliOpenAI')

export async function manageDeviceKey() {
  const { action } = await native.manageKey()
  if (action === 'saved') return 'API-Schlüssel auf diesem Gerät gespeichert.'
  if (action === 'deleted') return 'API-Schlüssel von diesem Gerät entfernt.'
  return ''
}

let sequence = 0

async function devicePlans(request: SuggestionRequest, signal?: AbortSignal) {
  const id = String(++sequence)
  const cancel = () => { void native.cancel({ id }) }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const { response } = await native.generate({ id, body: JSON.stringify(openAIRequest(request)) })
    return readOpenAIResponse(JSON.parse(response), request)
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}

async function serverPlans(request: SuggestionRequest, signal?: AbortSignal) {
  const url = endpoint || '/api/workout-suggestions'
  let response, data
  try {
    response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request), signal,
    })
    if (response.headers.get('content-type')?.includes('application/json')) data = await response.json()
  } catch {
    throw new Error('Workout-Server nicht erreichbar. Prüfe deine Verbindung.')
  }
  if (!data) {
    throw new Error('Workout-Server nicht erreichbar. Prüfe die API-Adresse.')
  }
  if (!response.ok) throw new Error(data.error || 'Vorschläge konnten nicht geladen werden.')

  return parsePlans(data.suggestions, request.readiness)
}

export async function getWorkoutSuggestions(options: Options, signal?: AbortSignal) {
  const request = parseRequest(options)
  const { ftp, range } = options
  if (!Number.isInteger(ftp) || ftp < 1 || ftp > 1000) throw new Error('Bitte prüfe deine FTP.')

  if (signal?.aborted) throw new Error('Anfrage abgebrochen.')
  const plans = await (usesDeviceKey ? devicePlans : serverPlans)(request, signal)
  return plans.map(plan => {
    const suggestion = toSuggestion(plan, request.minutes)
    for (const { from, ftp: target } of suggestion.workout.intervals) {
      for (const factor of [from ?? target, target]) {
        if (ergWatts(Math.round(ftp * factor), range) === undefined) {
          throw new Error('Die Zielwerte passen nicht zum Leistungsbereich deiner Rolle.')
        }
      }
    }
    return suggestion
  })
}
