// Interview: one real interview round for one application. It stores only
// references (application, résumé, stories, questions, transcript, review) —
// the JD, résumé text and stories live in their own records.
import type { CalendarEvent } from './events'
import { isoDate } from './events'
import { isMarket, type Market } from './markets'
import { GamePlanSchema, type GamePlanResult } from './schemas'

export type InterviewStatus = 'scheduled' | 'preparing' | 'completed' | 'reviewed' | 'cancelled'
export const INTERVIEW_STATUSES: readonly InterviewStatus[] = ['scheduled', 'preparing', 'completed', 'reviewed', 'cancelled']
export type InterviewType = 'recruiter' | 'hiring_manager' | 'behavioral' | 'product' | 'technical' | 'case' | 'panel' | 'final' | 'other'
export const INTERVIEW_TYPES: readonly InterviewType[] = ['recruiter', 'hiring_manager', 'behavioral', 'product', 'technical', 'case', 'panel', 'final', 'other']
export type InterviewLang = 'en' | 'zh' | 'mixed'

export type GamePlan = GamePlanResult & {
  engine: 'ai' | 'demo'
  generatedAt: number
  /** What the plan was built from, shown to the user. */
  basedOn: { jd: boolean; resume: string; facts: number; stories: number; studio: boolean; learnings: number }
}

/** Interview-specific preparation; never saved into the Career Brain automatically. */
export interface PrepNotes {
  whyCompany: string
  whyRole: string
  research: string
  questionsToAsk: string
  concerns: string
}

/** Sprint 5 reference (metadata only, file never stored). Sprint 6B recordings live in InterviewRecording + IndexedDB. */
export interface RecordingRef {
  name: string
  type: string
  size: number
  addedAt: number
}

export interface Interview {
  id: string
  applicationId: string
  opportunityId: string
  company: string
  role: string
  market: Market
  round: string
  interviewType: InterviewType
  language: InterviewLang
  /** Local date/time like calendar events; the linked event wins when present. */
  date: string
  time: string
  durationMinutes: number
  interviewerName: string
  interviewerRole: string
  meetingUrl: string
  status: InterviewStatus
  /** The résumé sent for this application (tailored copy, else base). */
  resumeId: string
  gamePlan: GamePlan | null
  storyIds: string[]
  /** Interview-specific notes per story. */
  storyNotes: Record<string, string>
  predictedQuestionIds: string[]
  practiceSessionIds: string[]
  transcriptId: string
  reviewId: string
  learningIds: string[]
  calendarEventId: string
  prep: PrepNotes
  recording: RecordingRef | null
  notes: string
  createdAt: number
  updatedAt: number
  completedAt: number
}

export const emptyPrep = (): PrepNotes => ({ whyCompany: '', whyRole: '', research: '', questionsToAsk: '', concerns: '' })

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [])
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d)

function parseGamePlan(raw: unknown): GamePlan | null {
  const parsed = GamePlanSchema.safeParse(raw)
  if (!parsed.success) return null
  const r = raw as Record<string, unknown>
  const b = (r.basedOn && typeof r.basedOn === 'object' ? r.basedOn : {}) as Record<string, unknown>
  return {
    ...parsed.data,
    engine: r.engine === 'ai' ? 'ai' : 'demo',
    generatedAt: Number(r.generatedAt) || Date.now(),
    basedOn: { jd: b.jd === true, resume: str(b.resume), facts: Number(b.facts) || 0, stories: Number(b.stories) || 0, studio: b.studio === true, learnings: Number(b.learnings) || 0 },
  }
}

export function parseInterviews(raw: unknown): Interview[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string') return []
    const p = (r.prep && typeof r.prep === 'object' ? r.prep : {}) as Record<string, unknown>
    const rec = r.recording as Record<string, unknown> | null | undefined
    const notes = (r.storyNotes && typeof r.storyNotes === 'object' ? r.storyNotes : {}) as Record<string, unknown>
    return [
      {
        id: r.id,
        applicationId: str(r.applicationId),
        opportunityId: str(r.opportunityId),
        company: str(r.company),
        role: str(r.role),
        market: isMarket(r.market) ? r.market : 'cn',
        round: str(r.round),
        interviewType: oneOf(r.interviewType, INTERVIEW_TYPES, 'other'),
        language: oneOf(r.language, ['en', 'zh', 'mixed'] as const, 'en'),
        date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '',
        time: /^\d{2}:\d{2}$/.test(r.time) ? r.time : '',
        durationMinutes: Number(r.durationMinutes) || 60,
        interviewerName: str(r.interviewerName),
        interviewerRole: str(r.interviewerRole),
        meetingUrl: str(r.meetingUrl),
        status: oneOf(r.status, INTERVIEW_STATUSES, 'scheduled'),
        resumeId: str(r.resumeId),
        gamePlan: parseGamePlan(r.gamePlan),
        storyIds: strs(r.storyIds),
        storyNotes: Object.fromEntries(Object.entries(notes).filter(([, v]) => typeof v === 'string' && v)) as Record<string, string>,
        predictedQuestionIds: strs(r.predictedQuestionIds),
        practiceSessionIds: strs(r.practiceSessionIds),
        transcriptId: str(r.transcriptId),
        reviewId: str(r.reviewId),
        learningIds: strs(r.learningIds),
        calendarEventId: str(r.calendarEventId),
        prep: { whyCompany: str(p.whyCompany), whyRole: str(p.whyRole), research: str(p.research), questionsToAsk: str(p.questionsToAsk), concerns: str(p.concerns) },
        recording: rec && typeof rec.name === 'string' ? { name: rec.name, type: str(rec.type), size: Number(rec.size) || 0, addedAt: Number(rec.addedAt) || Date.now() } : null,
        notes: str(r.notes),
        createdAt: Number(r.createdAt) || Date.now(),
        updatedAt: Number(r.updatedAt) || Date.now(),
        completedAt: Number(r.completedAt) || 0,
      } satisfies Interview,
    ]
  })
}

/** Date and time, taken from the linked calendar event when there is one (single source of truth). */
export function scheduleOf(iv: Interview, events: CalendarEvent[]): { date: string; time: string; duration: number } {
  const e = iv.calendarEventId ? events.find((x) => x.id === iv.calendarEventId) : undefined
  return e ? { date: e.date, time: e.time, duration: e.duration } : { date: iv.date, time: iv.time, duration: iv.durationMinutes }
}

/** Has the interview's date passed (end of day for date-only)? */
export function isPast(sched: { date: string; time: string; duration: number }, now = new Date()): boolean {
  if (!sched.date) return false
  if (!sched.time) return sched.date < isoDate(now)
  const [y, m, d] = sched.date.split('-').map(Number)
  const [h, mi] = sched.time.split(':').map(Number)
  return new Date(y, m - 1, d, h, mi + sched.duration).getTime() < now.getTime()
}

export type PrepStatus = 'not_started' | 'in_progress' | 'ready'
export function prepStatus(iv: Interview, practiced: number): PrepStatus {
  const parts = [!!iv.gamePlan, iv.storyIds.length > 0, practiced > 0]
  const n = parts.filter(Boolean).length
  return n === 0 ? 'not_started' : n === 3 ? 'ready' : 'in_progress'
}

/** History filters. */
export type InterviewFilter = 'upcoming' | 'completed' | 'needs_review' | 'all'
export function needsReview(iv: Interview, past: boolean): boolean {
  return iv.status !== 'cancelled' && iv.status !== 'reviewed' && (past || iv.status === 'completed' || !!iv.transcriptId)
}

/** Interviews that are open for this application, soonest first. */
export const forApplication = (list: Interview[], applicationId: string) => list.filter((i) => i.applicationId === applicationId)
