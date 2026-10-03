// Practice: question → answer → review → improve → try again.
// Every attempt is kept; nothing is overwritten.
import { CHECK_DIMENSIONS, ISSUE_KEYS, type CheckDimension, type IssueKey } from './schemas'

export interface PracticeCheck {
  dimension: CheckDimension
  status: 'clear' | 'improve' | 'unclear'
  note: string
}

export interface PracticeFeedback {
  summary: string
  checks: PracticeCheck[]
  /** Measured position of the direct answer (share of the answer), if found. */
  directRatio: number | null
  directSeconds: number | null
  ownershipQuestion: string
  strongerStructure: string
  betterStoryId: string
  betterStoryWhy: string
  issues: IssueKey[]
  engine: 'ai' | 'demo'
  createdAt: number
}

export interface PracticeAttempt {
  id: string
  questionId: string
  interviewId: string
  sessionId: string
  answerText: string
  durationSeconds: number
  /** True when timed from length rather than a stopwatch. */
  durationEstimated: boolean
  sourceType: 'text' | 'transcript'
  feedback: PracticeFeedback | null
  createdAt: number
}

/** A practice run. It counts toward goals once finished with at least one answer. */
export interface PracticeSession {
  id: string
  interviewId: string
  startedAt: number
  endedAt: number
}

export interface PracticeState {
  sessions: PracticeSession[]
  attempts: PracticeAttempt[]
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

function parseFeedback(raw: unknown): PracticeFeedback | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  return {
    summary: str(r.summary),
    checks: Array.isArray(r.checks)
      ? r.checks.flatMap((c: Record<string, unknown>) =>
          c && (CHECK_DIMENSIONS as readonly unknown[]).includes(c.dimension) ? [{ dimension: c.dimension as CheckDimension, status: c.status === 'clear' || c.status === 'unclear' ? c.status : 'improve', note: str(c.note) } as PracticeCheck] : [],
        )
      : [],
    directRatio: typeof r.directRatio === 'number' ? r.directRatio : null,
    directSeconds: typeof r.directSeconds === 'number' ? r.directSeconds : null,
    ownershipQuestion: str(r.ownershipQuestion),
    strongerStructure: str(r.strongerStructure),
    betterStoryId: str(r.betterStoryId),
    betterStoryWhy: str(r.betterStoryWhy),
    issues: Array.isArray(r.issues) ? r.issues.filter((x): x is IssueKey => (ISSUE_KEYS as readonly unknown[]).includes(x)) : [],
    engine: r.engine === 'ai' ? 'ai' : 'demo',
    createdAt: Number(r.createdAt) || Date.now(),
  }
}

export function parsePractice(raw: unknown): PracticeState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    sessions: Array.isArray(r.sessions)
      ? r.sessions.flatMap((s: Record<string, unknown>) => (s && typeof s.id === 'string' ? [{ id: s.id, interviewId: str(s.interviewId), startedAt: Number(s.startedAt) || Date.now(), endedAt: Number(s.endedAt) || 0 }] : []))
      : [],
    attempts: Array.isArray(r.attempts)
      ? r.attempts.flatMap((a: Record<string, unknown>) =>
          a && typeof a.id === 'string' && typeof a.questionId === 'string'
            ? [
                {
                  id: a.id,
                  questionId: a.questionId,
                  interviewId: str(a.interviewId),
                  sessionId: str(a.sessionId),
                  answerText: str(a.answerText),
                  durationSeconds: Number(a.durationSeconds) || 0,
                  durationEstimated: a.durationEstimated !== false,
                  sourceType: a.sourceType === 'transcript' ? 'transcript' : 'text',
                  feedback: parseFeedback(a.feedback),
                  createdAt: Number(a.createdAt) || Date.now(),
                } satisfies PracticeAttempt,
              ]
            : [],
        )
      : [],
  }
}

/** Finished sessions with at least one answer — the only ones goals count. */
export function completedSessions(p: PracticeState): PracticeSession[] {
  return p.sessions.filter((s) => s.endedAt > 0 && p.attempts.some((a) => a.sessionId === s.id && a.answerText.trim()))
}

export const attemptsFor = (p: PracticeState, questionId: string) => p.attempts.filter((a) => a.questionId === questionId).sort((a, b) => a.createdAt - b.createdAt)
