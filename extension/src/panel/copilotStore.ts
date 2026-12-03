// Career Copilot history: one record per analysed job, kept in the extension's own
// storage under its own key (separate from the Application Assistant's `ym_state`).
// Nothing here is ever written to the Job Board.
import { z } from 'zod'
import { ChatTurnSchema, CopilotAnalysisSchema, CopilotMetaSchema, type ChatTurn, type CopilotAnalysis, type CopilotMeta } from '../../../src/lib/copilot'
import type { Lang } from '../../../src/shared/autofill'

export const COPILOT_SCHEMA = 1
const KEY = 'ym_copilot'
/** Oldest records beyond this are dropped. */
export const MAX_RECORDS = 200

const VersionSchema = z.object({
  id: z.string(),
  at: z.number(),
  provider: z.enum(['claude-cli', 'mock']),
  model: z.string(),
  durationMs: z.number(),
  result: CopilotAnalysisSchema,
})
export type AnalysisVersion = z.infer<typeof VersionSchema>

const RecordSchema = z.object({
  id: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  jd: z.string(),
  meta: CopilotMetaSchema,
  language: z.enum(['en', 'zh']),
  /** The confirmed-profile text the analysis used (no contact details), so follow-ups stay consistent. */
  profile: z.string(),
  profileVersion: z.string(),
  /** Newest last. Reassess (next step) appends; the first entry is the original analysis. */
  versions: z.array(VersionSchema).min(1),
  chat: z.array(ChatTurnSchema),
  /** The Job Board application this was saved to, once the user confirms that (later step). */
  boardJobId: z.string().nullable(),
})
export type CopilotRecord = z.infer<typeof RecordSchema>

export interface CopilotDraft {
  jd: string
  meta: CopilotMeta
}

export interface CopilotState {
  schema: number
  records: CopilotRecord[]
  /** The unsent New Analysis input, kept when the panel closes. */
  draft: CopilotDraft
}

export const EMPTY_META: CopilotMeta = { company: '', role: '', location: '', source: '', link: '' }
export const emptyCopilotState = (): CopilotState => ({ schema: COPILOT_SCHEMA, records: [], draft: { jd: '', meta: EMPTY_META } })

/** Invalid records are skipped one by one, so one bad entry never loses the rest. */
export function parseCopilotState(raw: unknown): CopilotState {
  const base = emptyCopilotState()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Record<string, unknown>
  const records = Array.isArray(r.records) ? r.records.flatMap((x) => { const p = RecordSchema.safeParse(x); return p.success ? [p.data] : [] }) : []
  const d = (r.draft ?? {}) as Record<string, unknown>
  const meta = CopilotMetaSchema.safeParse(d.meta)
  return { schema: COPILOT_SCHEMA, records, draft: { jd: typeof d.jd === 'string' ? d.jd : '', meta: meta.success ? meta.data : EMPTY_META } }
}

export interface CopilotStore {
  get: () => Promise<CopilotState>
  update: (fn: (s: CopilotState) => CopilotState) => Promise<CopilotState>
}

const keep = (s: CopilotState): CopilotState => ({ ...s, records: [...s.records].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_RECORDS) })

/** Serialises updates so two quick writes never overwrite each other. */
function queued(read: () => Promise<unknown>, write: (s: CopilotState) => Promise<void>): CopilotStore {
  let chain: Promise<unknown> = Promise.resolve()
  return {
    get: async () => parseCopilotState(await read()),
    update: (fn) => {
      const next = chain.then(async () => {
        const s = keep(fn(parseCopilotState(await read())))
        await write(s)
        return s
      })
      chain = next.catch(() => {})
      return next
    },
  }
}

export const chromeCopilotStore: CopilotStore = queued(
  async () => (await chrome.storage.local.get(KEY))[KEY],
  (s) => chrome.storage.local.set({ [KEY]: s }),
)

/** For the local test harness (a normal web page). */
export const localCopilotStore: CopilotStore = queued(
  async () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? 'null')
    } catch {
      return null
    }
  },
  async (s) => localStorage.setItem(KEY, JSON.stringify(s)),
)

// ---- record helpers -------------------------------------------------------

export const latest = (r: CopilotRecord): AnalysisVersion => r.versions[r.versions.length - 1]

export function recordTitle(r: CopilotRecord): { company: string; role: string } {
  const x = latest(r).result.extracted
  return { company: r.meta.company.trim() || x.company.trim(), role: r.meta.role.trim() || x.role.trim() }
}

export function newRecord(input: {
  jd: string
  meta: CopilotMeta
  language: Lang
  profile: string
  profileVersion: string
  run: { requestId: string; provider: 'claude-cli' | 'mock'; model: string; durationMs: number; result: CopilotAnalysis }
}): CopilotRecord {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    jd: input.jd,
    meta: input.meta,
    language: input.language,
    profile: input.profile,
    profileVersion: input.profileVersion,
    versions: [{ id: input.run.requestId, at: now, provider: input.run.provider, model: input.run.model, durationMs: input.run.durationMs, result: input.run.result }],
    chat: [],
    boardJobId: null,
  }
}

/** Adds one follow-up exchange to the record it belongs to (never to whichever record is open). */
export function appendChat(s: CopilotState, recordId: string, turns: ChatTurn[]): CopilotState {
  return { ...s, records: s.records.map((r) => (r.id === recordId ? { ...r, chat: [...r.chat, ...turns], updatedAt: Date.now() } : r)) }
}
