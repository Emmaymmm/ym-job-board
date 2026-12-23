// Member mode: instead of calling an API, the app writes the prompt for an AI task, the user
// runs it in their own ChatGPT or Claude (which can search the web with a paid plan) and
// pastes the JSON reply back. Same prompts and schemas as the API (TASKS).
import { z } from 'zod'
import { TASKS } from './engine'

export function manualPrompt(path: string, body: unknown): { prompt: string; web: 'search' | 'fetch' | null } {
  const t = TASKS[path]
  if (!t) throw new Error(`Unknown AI task ${path}`)
  const web = t.web?.(body) ?? null
  const { $schema: _ignored, ...schema } = z.toJSONSchema(t.schema) as Record<string, unknown>
  const webNote =
    web === 'search'
      ? 'Use web search now. Find real postings that are open today and give each one its real link. Never invent a posting, company or link; return fewer results rather than made-up ones.\n\n'
      : web === 'fetch'
        ? 'If you can browse the web, open the posting link given below and read the job description before answering.\n\n'
        : ''
  const prompt = `${webNote}${t.system}\n\n${t.prompt(body)}\n\nReply with only one JSON object (no other text) matching this JSON Schema:\n${JSON.stringify(schema, null, 2)}`
  return { prompt, web }
}
