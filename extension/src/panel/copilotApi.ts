import type { z } from 'zod'
import {
  CopilotAnalyzeResponseSchema,
  CopilotChatResponseSchema,
  CopilotReassessResponseSchema,
  CopilotStatusSchema,
  type CopilotAnalyzeRequest,
  type CopilotAnalyzeResponse,
  type CopilotChatRequest,
  type CopilotChatResponse,
  type CopilotReassessRequest,
  type CopilotReassessResponse,
  type CopilotStatus,
} from '../../../src/lib/copilot'

export interface CopilotClient {
  status: () => Promise<CopilotStatus | null>
  analyze: (req: CopilotAnalyzeRequest) => Promise<CopilotAnalyzeResponse>
  chat: (req: CopilotChatRequest) => Promise<CopilotChatResponse>
  reassess: (req: CopilotReassessRequest) => Promise<CopilotReassessResponse>
}

export class CopilotRequestError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** Career Copilot on the Career Workspace's local server (Claude plan via the official CLI). */
export function httpCopilot(getUrl: () => string): CopilotClient {
  const post = async <T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> => {
    let r: Response
    try {
      r = await fetch(`${getUrl()}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    } catch {
      throw new CopilotRequestError('unavailable', 'Career Workspace is not running (npm run dev).')
    }
    const data = await r.json().catch(() => null)
    if (!r.ok) throw new CopilotRequestError(typeof data?.code === 'string' ? data.code : 'error', typeof data?.error === 'string' ? data.error : `Request failed (${r.status})`)
    // Malformed output is rejected, never shown.
    const parsed = schema.safeParse(data)
    if (!parsed.success) throw new CopilotRequestError('bad_output', 'The result had an unexpected shape, so it was not shown.')
    return parsed.data
  }
  return {
    status: async () => {
      try {
        const r = await fetch(`${getUrl()}/api/copilot/status`)
        if (!r.ok) return null
        const parsed = CopilotStatusSchema.safeParse(await r.json())
        return parsed.success ? parsed.data : null
      } catch {
        return null
      }
    },
    analyze: (req) => post('/api/copilot/analyze', req, CopilotAnalyzeResponseSchema),
    chat: (req) => post('/api/copilot/chat', req, CopilotChatResponseSchema),
    reassess: (req) => post('/api/copilot/reassess', req, CopilotReassessResponseSchema),
  }
}
