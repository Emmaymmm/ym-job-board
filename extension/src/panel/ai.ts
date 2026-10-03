import { ApplicationAnswersSchema } from '../../../src/lib/schemas'
import type { AiClient } from './api'

/** Talks to the Career Workspace's local AI server (the API key stays there). */
export function httpAi(getUrl: () => string): AiClient {
  return {
    status: async () => {
      try {
        const r = await fetch(`${getUrl()}/api/ai/status`)
        if (!r.ok) return 'unavailable'
        return (await r.json()).configured === true ? 'connected' : 'demo'
      } catch {
        return 'unavailable'
      }
    },
    draft: async (req) => {
      const r = await fetch(`${getUrl()}/api/ai/application-answers`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) })
      const data = await r.json().catch(() => null)
      if (!r.ok) throw new Error(typeof data?.error === 'string' ? data.error : `AI request failed (${r.status})`)
      // Malformed AI output is rejected, never shown as a suggestion.
      const parsed = ApplicationAnswersSchema.safeParse(data)
      if (!parsed.success) throw new Error('The AI returned an unexpected result, so it was not used.')
      return parsed.data
    },
  }
}
