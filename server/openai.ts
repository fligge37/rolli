import { openAIRequest, readOpenAIResponse } from '../src/openai.ts'
import type { SuggestionRequest } from '../src/suggestionPlan.ts'

export class OpenAIError extends Error {}

export async function generatePlans(request: SuggestionRequest, key: string, signal: AbortSignal) {
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify(openAIRequest(request)),
  })
  if (!response.ok) {
    console.warn('OpenAI HTTP', response.status, response.headers.get('x-request-id'))
    if (response.status === 401) throw new OpenAIError('OpenAI lehnt den API-Schlüssel ab. Prüfe OPENAI_API_KEY auf dem Server.')
    if (response.status === 429) throw new OpenAIError('OpenAI-Limit erreicht. Versuche es später erneut oder prüfe dein API-Guthaben.')
    throw new Error('OpenAI-Anfrage fehlgeschlagen.')
  }
  return readOpenAIResponse(await response.json(), request)
}
