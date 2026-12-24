import { FitAnalysisSchema } from './schemas'
import { isStageId } from './stages'
import { isMarket, parseMarketSettings, type Market } from './markets'
import { parseJdAnalysis, parseStudio } from './studio'
import { parseAutoApply } from './autoApply'
import type { FitAnalysis, Job } from '../types/job'

export const STORAGE_KEY = 'ym-job-board:v1'
export const PROFILE_KEY = 'ym-job-board:profile'
export const LEADS_KEY = 'ym-job-board:leads'
export const MARKET_KEY = 'ym-job-board:market'
export const BOARD_COUNTRY_KEY = 'ym-job-board:board-country'
export const CRITERIA_KEY = 'ym-job-board:criteria'
export const OPPORTUNITIES_KEY = 'ym-job-board:opportunities'
export const STRATEGY_KEY = 'ym-job-board:search-strategy'
export const FEEDBACK_KEY = 'ym-job-board:search-feedback'
export const DISCOVER_PREFS_KEY = 'ym-job-board:discover-prefs'
/** Bumped when stored shapes change; see migrations in the parse functions. v2 = Sprint 2 opportunities, v3 = Sprint 3 Career Brain + Application Studio, v4 = Sprint 4 goals + application dates, v5 = Sprint 5 interviews, Story Bank, Question Bank, practice, transcripts, v6 = Sprint 6A Application Profile + extension sync (all additive). */
export const SCHEMA_VERSION_KEY = 'ym-job-board:schema-version'
export const SCHEMA_VERSION = 6
export const FACTS_KEY = 'ym-job-board:career-facts'
export const RESUMES_KEY = 'ym-job-board:resume-library'
export const ANSWERS_KEY = 'ym-job-board:answer-library'
export const PLAYBOOKS_KEY = 'ym-job-board:playbooks'
export const STYLE_EDITS_KEY = 'ym-job-board:style-edits'
export const GOALS_KEY = 'ym-job-board:career-goals'
export const INTERVIEWS_KEY = 'ym-job-board:interviews'
export const STORIES_KEY = 'ym-job-board:story-bank'
export const QUESTIONS_KEY = 'ym-job-board:interview-questions'
export const PRACTICE_KEY = 'ym-job-board:practice-attempts'
export const TRANSCRIPTS_KEY = 'ym-job-board:interview-transcripts'
export const REVIEWS_KEY = 'ym-job-board:interview-reviews'
export const LEARNINGS_KEY = 'ym-job-board:interview-learnings'
export const INTERVIEW_PLAYBOOK_KEY = 'ym-job-board:interview-playbook'
export const CORE_ANSWERS_KEY = 'ym-job-board:core-answers'
export const APP_PROFILE_KEY = 'ym-job-board:application-profile'
export const EXT_SYNC_KEY = 'ym-job-board:extension-sync'
export const EXT_INBOX_KEY = 'ym-job-board:extension-inbox'
export const EVENTS_KEY = 'ym-job-board:events'
export const CALENDAR_KEY = 'ym-job-board:calendar'
export const CALENDAR_VIEW_KEY = 'ym-job-board:calendar-view'
export const ALL_KEYS = [
  STORAGE_KEY,
  PROFILE_KEY,
  LEADS_KEY,
  MARKET_KEY,
  CRITERIA_KEY,
  EVENTS_KEY,
  CALENDAR_KEY,
  CALENDAR_VIEW_KEY,
  OPPORTUNITIES_KEY,
  STRATEGY_KEY,
  FEEDBACK_KEY,
  DISCOVER_PREFS_KEY,
  SCHEMA_VERSION_KEY,
  FACTS_KEY,
  RESUMES_KEY,
  ANSWERS_KEY,
  PLAYBOOKS_KEY,
  STYLE_EDITS_KEY,
  GOALS_KEY,
  INTERVIEWS_KEY,
  STORIES_KEY,
  QUESTIONS_KEY,
  PRACTICE_KEY,
  TRANSCRIPTS_KEY,
  REVIEWS_KEY,
  LEARNINGS_KEY,
  INTERVIEW_PLAYBOOK_KEY,
  CORE_ANSWERS_KEY,
  APP_PROFILE_KEY,
  EXT_SYNC_KEY,
  EXT_INBOX_KEY,
]

/**
 * Keys added after the original backup format (Sprint 3–5): Career Brain, Goals and
 * Interview Intelligence. Backed up verbatim under `data`; each is re-validated by its
 * own parser when the app loads, so a malformed or missing section falls back safely.
 */
export const EXTENDED_BACKUP_KEYS = [
  FACTS_KEY,
  RESUMES_KEY,
  ANSWERS_KEY,
  PLAYBOOKS_KEY,
  STYLE_EDITS_KEY,
  GOALS_KEY,
  INTERVIEWS_KEY,
  STORIES_KEY,
  QUESTIONS_KEY,
  PRACTICE_KEY,
  TRANSCRIPTS_KEY,
  REVIEWS_KEY,
  LEARNINGS_KEY,
  INTERVIEW_PLAYBOOK_KEY,
  CORE_ANSWERS_KEY,
  APP_PROFILE_KEY,
  EXT_INBOX_KEY,
] as const

export const str = (v: unknown) => (typeof v === 'string' ? v : '')

function toAnalysis(raw: unknown): FitAnalysis | null {
  const parsed = FitAnalysisSchema.safeParse(raw)
  if (!parsed.success) return null
  const at = (raw as { analyzedAt?: unknown }).analyzedAt
  return { ...parsed.data, analyzedAt: typeof at === 'number' ? at : Date.now() }
}

/** Coerce one stored record into a valid Job, or drop it. */
export function toJob(raw: unknown): Job | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || !isStageId(r.status)) return null
  const now = Date.now()
  return {
    id: r.id,
    company: str(r.company),
    role: str(r.role),
    location: str(r.location),
    salary: str(r.salary),
    link: str(r.link),
    status: r.status,
    appliedDate: str(r.appliedDate),
    notes: str(r.notes),
    jd: str(r.jd),
    source: str(r.source),
    analysis: toAnalysis(r.analysis),
    market: isMarket(r.market) ? r.market : readActiveMarket(),
    ...(typeof r.country === 'string' ? { country: r.country } : {}),
    ...(typeof r.opportunityId === 'string' && r.opportunityId ? { opportunityId: r.opportunityId } : {}),
    ...(r.studio ? { studio: parseStudio(r.studio, parseJdAnalysis) } : {}),
    ...(parseAutoApply(r.autoApply) ? { autoApply: parseAutoApply(r.autoApply) } : {}),
    ...optionalDates(r),
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : now,
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
/** Sprint 4 application fields; absent on older records, which stay valid. */
function optionalDates(r: Record<string, unknown>): Partial<Job> {
  const out: Partial<Job> = {}
  for (const k of ['followUpDate', 'applicationDeadline', 'offerDeadline'] as const) if (typeof r[k] === 'string' && DATE.test(r[k] as string)) out[k] = r[k] as string
  if (typeof r.nextAction === 'string' && r.nextAction.trim()) out.nextAction = r.nextAction
  if (r.dateEvents && typeof r.dateEvents === 'object') {
    const e = r.dateEvents as Record<string, unknown>
    out.dateEvents = Object.fromEntries((['followUp', 'deadline', 'offer'] as const).filter((k) => typeof e[k] === 'string' && e[k]).map((k) => [k, e[k]]))
  }
  return out
}

export function parseJobs(raw: unknown): Job[] {
  return Array.isArray(raw) ? raw.map(toJob).filter((j): j is Job => j !== null) : []
}

/**
 * Test builds (PR previews) keep their data under their own prefix, so trying a new
 * version never touches the real board's data. Empty for the real site and local dev.
 */
export const STORAGE_NS: string = import.meta.env.VITE_STORAGE_NS ?? ''
/** The localStorage key a logical key is stored under. */
export const physicalKey = (key: string) => STORAGE_NS + key

/** Called after a key's stored value really changes (cloud sync listens). `undefined` = removed. */
export const writeListeners = new Set<(key: string, raw: string | undefined) => void>()

export function readKey(key: string): unknown {
  try {
    const value = localStorage.getItem(physicalKey(key))
    return value === null ? undefined : JSON.parse(value)
  } catch {
    return undefined
  }
}

export function writeKey(key: string, value: unknown): void {
  try {
    const raw = JSON.stringify(value)
    if (raw === undefined) return removeKey(key)
    if (localStorage.getItem(physicalKey(key)) === raw) return
    localStorage.setItem(physicalKey(key), raw)
    writeListeners.forEach((fn) => fn(key, raw))
  } catch {
    // Storage full or unavailable (private mode) — keep working in memory.
  }
}

export function removeKey(key: string): void {
  try {
    if (localStorage.getItem(physicalKey(key)) === null) return
    localStorage.removeItem(physicalKey(key))
    writeListeners.forEach((fn) => fn(key, undefined))
  } catch {
    // unavailable — nothing to remove
  }
}

/** The market currently shown; jobs saved before markets existed are assigned to it. */
export const readActiveMarket = (): Market => parseMarketSettings(readKey(MARKET_KEY)).activeMarket

export const loadJobs = () => parseJobs(readKey(STORAGE_KEY))
export const saveJobs = (jobs: Job[]) => writeKey(STORAGE_KEY, jobs)
