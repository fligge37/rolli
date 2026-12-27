import type { IncomingMessage, ServerResponse } from 'node:http'
import { parseRequest } from '../src/suggestionPlan.ts'
import { generatePlans, OpenAIError } from './openai.ts'

export const path = '/api/workout-suggestions'

export function workoutApi(key?: string) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    function send(status: number, body: unknown) {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(body))
    }

    if (req.url !== path) return send(404, { error: 'Unbekannter Pfad.' })
    if (req.headers.origin === 'capacitor://localhost') {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin)
      res.setHeader('Access-Control-Allow-Methods', 'POST')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
      if (req.method === 'OPTIONS') {
        res.writeHead(204).end()
        return
      }
    } else if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host &&
      req.headers.origin !== 'https://' + req.headers.host) {
      return send(403, { error: 'Zugriff verweigert.' })
    }
    if (req.method !== 'POST') return send(405, { error: 'POST erforderlich.' })
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
      return send(415, { error: 'JSON erforderlich.' })
    }
    if (!key) return send(503, { error: 'Auf dem Server fehlt OPENAI_API_KEY.' })

    let request
    try {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) return send(413, { error: 'Anfrage zu groß.' })
      }
      request = parseRequest(JSON.parse(body))
    } catch {
      return send(400, { error: 'Prüfe Tagesform, Dauer und Trainingsziel.' })
    }

    const controller = new AbortController()
    res.on('close', () => controller.abort())
    const timer = setTimeout(() => controller.abort(), 30_000)
    try {
      const suggestions = await generatePlans(request, key, controller.signal)
      send(200, { suggestions })
    } catch (err) {
      if (res.destroyed) return
      const error = err instanceof OpenAIError ? err.message : 'Keine passenden Vorschläge erhalten. Versuche es später erneut.'
      send(502, { error })
    } finally {
      clearTimeout(timer)
    }
  }
}
