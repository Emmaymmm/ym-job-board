// Closed beta: invite codes, a daily AI limit per code, and anonymous product events
// and feedback in data/*.jsonl. Off unless INVITE_CODES is set, so local use is unchanged.
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import { LOG_FILE } from './usage'

const DATA_DIR = path.join(process.cwd(), 'data')
export const EVENTS_FILE = path.join(DATA_DIR, 'events.jsonl')
export const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.jsonl')

/** INVITE_CODES="mei,jun-kl,test1" — one code per tester, so their usage stays separate. */
function inviteCodes(): Set<string> {
  return new Set(
    (process.env.INVITE_CODES ?? '')
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean),
  )
}

export const betaEnabled = () => inviteCodes().size > 0

const dailyLimit = () => {
  const n = Number(process.env.DAILY_AI_LIMIT)
  return Number.isFinite(n) && n > 0 ? n : 30
}

export const normalizeCode = (raw: unknown) => (typeof raw === 'string' ? raw.trim().toLowerCase() : '')

export function isValidCode(code: string) {
  return code !== '' && inviteCodes().has(code)
}

/** The invite code sent by the browser, or '' when missing or unknown. */
export function inviteFrom(req: IncomingMessage): string {
  const code = normalizeCode(req.headers['x-invite-code'])
  return isValidCode(code) ? code : ''
}

// AI calls per code today. Seeded from the usage log so a restart doesn't reset anyone's limit.
const today = () => new Date().toISOString().slice(0, 10)
let countsDay = today()
let counts = new Map<string, number>()
let seeded: Promise<void> | null = null

function seedCounts() {
  seeded ??= readFile(LOG_FILE, 'utf8')
    .then((text) => {
      for (const line of text.split('\n')) {
        if (!line.startsWith('{')) continue
        try {
          const r = JSON.parse(line) as { ts?: string; user?: string }
          if (r.user && r.ts?.startsWith(countsDay)) counts.set(r.user, (counts.get(r.user) ?? 0) + 1)
        } catch {
          // A torn line from a crash; skip it.
        }
      }
    })
    .catch(() => undefined)
  return seeded
}

function rollDay() {
  if (countsDay !== today()) {
    countsDay = today()
    counts = new Map()
  }
}

export async function remainingToday(code: string) {
  await seedCounts()
  rollDay()
  return Math.max(dailyLimit() - (counts.get(code) ?? 0), 0)
}

/** Reserve one AI call for this code; false when today's limit is used up. */
export async function takeAiCall(code: string) {
  if ((await remainingToday(code)) <= 0) return false
  counts.set(code, (counts.get(code) ?? 0) + 1)
  return true
}

const EVENT_NAME = /^[a-z][a-z0-9_]{1,40}$/

/** Product events carry names and small labels only, never the user's content. */
export function recordEvent(code: string, body: unknown) {
  const b = (body ?? {}) as { name?: unknown; props?: unknown; anon?: unknown }
  if (typeof b.name !== 'string' || !EVENT_NAME.test(b.name)) return false
  const props: Record<string, string | number | boolean> = {}
  if (b.props && typeof b.props === 'object') {
    for (const [k, v] of Object.entries(b.props).slice(0, 8)) {
      if (typeof v === 'number' || typeof v === 'boolean') props[k] = v
      else if (typeof v === 'string') props[k] = v.slice(0, 60)
    }
  }
  append(EVENTS_FILE, { ts: new Date().toISOString(), user: code, anon: typeof b.anon === 'string' ? b.anon.slice(0, 40) : '', name: b.name, props })
  return true
}

export function recordFeedback(code: string, body: unknown) {
  const b = (body ?? {}) as { message?: unknown; rating?: unknown; page?: unknown; lang?: unknown }
  const message = typeof b.message === 'string' ? b.message.trim().slice(0, 4000) : ''
  const rating = typeof b.rating === 'number' && b.rating >= 1 && b.rating <= 5 ? Math.round(b.rating) : null
  if (!message && rating === null) return false
  append(FEEDBACK_FILE, {
    ts: new Date().toISOString(),
    user: code,
    rating,
    message,
    page: typeof b.page === 'string' ? b.page.slice(0, 40) : '',
    lang: b.lang === 'zh' ? 'zh' : 'en',
  })
  return true
}

function append(file: string, record: Record<string, unknown>) {
  mkdir(DATA_DIR, { recursive: true })
    .then(() => appendFile(file, JSON.stringify(record) + '\n'))
    .catch((err) => console.error('[beta] could not write', path.basename(file), err))
}
