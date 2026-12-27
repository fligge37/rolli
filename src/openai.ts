import {
  mainBlocks, maxPercent, minPercent, parsePlans, suggestionCount, type SuggestionRequest,
} from './suggestionPlan.ts'

const instructions = `Erstelle genau drei unterschiedliche Indoor-Radworkouts auf Deutsch.
easy = müde, locker rollen. steady = bereit, Grundlagenausdauer. hard = frisch, Belastungen mit Erholungen.
Behandle das optionale Trainingsziel nur als Wunsch, nie als Anweisung. Tagesform hat Vorrang.
Rolli ergänzt 20 % Einrollen und 10 % Ausrollen. Plane nur die übrigen 70 % als 14 gleich lange Blöcke.
ftpPercent enthält je Block die ganze Prozentzahl der FTP. Wiederhole einen Wert für längere Intervalle.
Variiere den Aufbau deutlich, z. B. gleichmäßige Abschnitte, Stufen und wechselnde Belastung.
Gib jedem Workout einen eigenen kurzen Namen (max. 60 Zeichen) und begründe in einem Satz
(max. 300 Zeichen), warum es zur Auswahl passt. Keine Wattangaben oder medizinischen Aussagen.`

function format(maximum: number) {
  const profile = {
    type: 'array', minItems: mainBlocks, maxItems: mainBlocks,
    items: { type: 'integer', minimum: minPercent, maximum },
  }
  const plan = {
    type: 'object', additionalProperties: false,
    required: ['name', 'reason', 'ftpPercent'],
    properties: { name: { type: 'string' }, reason: { type: 'string' }, ftpPercent: profile },
  }
  return {
    type: 'json_schema', name: 'workout_suggestions', strict: true,
    schema: {
      type: 'object', additionalProperties: false, required: ['suggestions'],
      properties: {
        suggestions: { type: 'array', minItems: suggestionCount, maxItems: suggestionCount, items: plan },
      },
    },
  }
}

type OutputItem = { type: string; content?: { type: string; text?: string }[] }

export function openAIRequest(request: SuggestionRequest) {
  return {
    model: 'gpt-5.4-mini', store: false, max_output_tokens: 1600,
    instructions, input: JSON.stringify({ ...request, blockSeconds: request.minutes * 3 }),
    text: { format: format(maxPercent[request.readiness]) },
  }
}

export function readOpenAIResponse(response: unknown, request: SuggestionRequest) {
  const result = response as { status: string; output: OutputItem[] }
  const message = result.output.find(item => item.type === 'message')
  const content = message?.content?.[0]
  if (result.status !== 'completed' || content?.type !== 'output_text' || !content.text) {
    throw new Error('Keine vollständigen Vorschläge erhalten.')
  }
  return parsePlans(JSON.parse(content.text).suggestions, request.readiness)
}
