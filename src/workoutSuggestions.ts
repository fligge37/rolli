import { Capacitor, registerPlugin } from '@capacitor/core'
import { ergWatts } from './ble/erg.ts'
import type { PowerRange } from './ble/protocol.ts'
import { parseApplePlans, parseRequest, toSuggestion, type SuggestionRequest } from './suggestionPlan.ts'

type Options = SuggestionRequest & { ftp: number; range?: PowerRange }

export const hasAppleWorkouts = Capacitor.isPluginAvailable('RolliAppleWorkouts')

const apple = registerPlugin<{
  generate(options: SuggestionRequest & { id: string }): Promise<{ suggestions: unknown }>
  cancel(options: { id: string }): Promise<void>
}>('RolliAppleWorkouts')

let sequence = 0

async function devicePlans(request: SuggestionRequest, signal?: AbortSignal) {
  const id = String(++sequence)
  const cancel = () => { void apple.cancel({ id }) }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const { suggestions } = await apple.generate({ id, ...request })
    if (signal?.aborted) throw new Error('Anfrage abgebrochen.')
    return parseApplePlans(suggestions, request.readiness)
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}

export async function getWorkoutSuggestions(options: Options, signal?: AbortSignal) {
  const request = parseRequest(options)
  const { ftp, range } = options
  if (!Number.isInteger(ftp) || ftp < 1 || ftp > 1000) throw new Error('Bitte prüfe deine FTP.')

  if (signal?.aborted) throw new Error('Anfrage abgebrochen.')
  if (!hasAppleWorkouts) throw new Error('KI-Vorschläge sind in der App auf iPhone und iPad verfügbar.')
  const plans = await devicePlans(request, signal)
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
