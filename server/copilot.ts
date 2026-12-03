// Career Copilot endpoints on the local dev/preview server. Inference goes through the
// official Claude Code CLI with the user's Claude plan (server/claudeCli.ts). These
// endpoints only read the request and return text — they never touch the Job Board.
import type { IncomingMessage } from 'node:http'
import { z } from 'zod'
import {
  analyzeUserPrompt,
  chatUserPrompt,
  COPILOT_SYSTEM,
  CopilotAnalysisSchema,
  CopilotAnalyzeRequestSchema,
  CopilotChatRequestSchema,
  CopilotReassessRequestSchema,
  CopilotReassessResultSchema,
  reassessUserPrompt,
  type CopilotAnalyzeResponse,
  type CopilotReassessResponse,
  type CopilotChatResponse,
  type CopilotStatus,
} from '../src/lib/copilot'
import { assertSubscription, authStatus, CliError, runClaude, type AuthInfo, type CliOptions } from './claudeCli'

const jsonSchema = (schema: z.ZodType) => {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>
  return rest
}
const ANALYSIS_JSON_SCHEMA = jsonSchema(CopilotAnalysisSchema)
const REASSESS_JSON_SCHEMA = jsonSchema(CopilotReassessResultSchema)

/**
 * Only the extension (chrome-extension://…) or this app's own pages may call Copilot,
 * so a web page in another tab cannot spend the user's plan.
 */
export function allowedOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  if (!origin) return true
  if (origin.startsWith('chrome-extension://')) return true
  const host = req.headers.host
  return !!host && (origin === `http://${host}` || origin === `https://${host}`)
}

export class CopilotError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function createCopilot(opts: CliOptions = {}) {
  let auth: { at: number; info: AuthInfo } | null = null
  const checkAuth = async (fresh = false) => {
    if (fresh || !auth || Date.now() - auth.at > 60000) auth = { at: Date.now(), info: await authStatus(opts) }
    return auth.info
  }
  const parse = <T>(schema: z.ZodType<T>, body: unknown): T => {
    const r = schema.safeParse(body)
    if (!r.success) throw new CopilotError(400, 'bad_request', `Invalid request: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ').slice(0, 300)}`)
    return r.data
  }
  const guarded = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      assertSubscription(await checkAuth())
      return await fn()
    } catch (e) {
      if (e instanceof CliError) {
        if (e.code === 'not_logged_in' || e.code === 'api_key_auth') auth = null
        throw new CopilotError(e.status, e.code, e.message)
      }
      throw e
    }
  }

  return {
    status: async (): Promise<CopilotStatus> => {
      try {
        const a = await checkAuth(true)
        assertSubscription(a)
        return { provider: 'claude-cli', ready: true, cliVersion: a.cliVersion, authMethod: a.authMethod }
      } catch (e) {
        if (e instanceof CliError) return { provider: 'claude-cli', ready: false, code: e.code, message: e.message }
        throw e
      }
    },

    analyze: (body: unknown): Promise<CopilotAnalyzeResponse> => {
      const req = parse(CopilotAnalyzeRequestSchema, body)
      return guarded(async () => {
        const run = await runClaude({ system: COPILOT_SYSTEM, prompt: analyzeUserPrompt(req), jsonSchema: ANALYSIS_JSON_SCHEMA }, opts)
        const result = CopilotAnalysisSchema.safeParse(run.structured)
        if (!result.success) throw new CopilotError(502, 'bad_output', 'Claude returned an analysis in an unexpected shape, so it was not shown. Try again.')
        return { requestId: req.requestId, provider: 'claude-cli', model: run.model, durationMs: run.durationMs, result: result.data }
      })
    },

    /** A new version from the original JD + added context (+ the updated profile, if the user chose it). */
    reassess: (body: unknown): Promise<CopilotReassessResponse> => {
      const req = parse(CopilotReassessRequestSchema, body)
      return guarded(async () => {
        const run = await runClaude({ system: COPILOT_SYSTEM, prompt: reassessUserPrompt(req), jsonSchema: REASSESS_JSON_SCHEMA }, opts)
        const parsed = CopilotReassessResultSchema.safeParse(run.structured)
        if (!parsed.success) throw new CopilotError(502, 'bad_output', 'Claude returned a reassessment in an unexpected shape, so it was not used. The previous version is unchanged.')
        const { changes, ...result } = parsed.data
        return { requestId: req.requestId, provider: 'claude-cli', model: run.model, durationMs: run.durationMs, result, changes }
      })
    },

    /** Follow-ups replay the JD, profile, previous analysis and conversation — no CLI session state. */
    chat: (body: unknown): Promise<CopilotChatResponse> => {
      const req = parse(CopilotChatRequestSchema, body)
      return guarded(async () => {
        const run = await runClaude({ system: COPILOT_SYSTEM, prompt: chatUserPrompt(req) }, opts)
        if (!run.text.trim()) throw new CopilotError(502, 'bad_output', 'Claude returned an empty reply. Try again.')
        return { requestId: req.requestId, provider: 'claude-cli', model: run.model, durationMs: run.durationMs, reply: run.text }
      })
    },
  }
}
