// Career Goals: outcomes the user is working towards — not a to-do list.
// Progress for application goals comes only from real Tracker records the
// user marked Applied; nothing is inferred from opened links.
import type { Market } from './markets'
import { isMarket } from './markets'
import { isoDate, parseDate } from './events'
import { allUnits, type ResumeLibrary } from './resumes'
import type { Job } from '../types/job'
import type { Opportunity } from './opportunities'

export type GoalType = 'quantity' | 'milestone' | 'learning'
export const GOAL_TYPES: readonly GoalType[] = ['quantity', 'milestone', 'learning']

export type GoalCategory =
  | 'applications'
  | 'resume'
  | 'interview'
  | 'portfolio'
  | 'project'
  | 'website'
  | 'learning'
  | 'skill'
  | 'certification'
  | 'networking'
  | 'custom'
export const GOAL_CATEGORIES: readonly GoalCategory[] = ['applications', 'resume', 'interview', 'portfolio', 'project', 'website', 'learning', 'skill', 'certification', 'networking', 'custom']

/** Display groups on the Goals page. */
export const CATEGORY_GROUP: Record<GoalCategory, 'jobSearch' | 'projects' | 'learning' | 'other'> = {
  applications: 'jobSearch',
  resume: 'jobSearch',
  interview: 'jobSearch',
  networking: 'jobSearch',
  portfolio: 'projects',
  project: 'projects',
  website: 'projects',
  learning: 'learning',
  skill: 'learning',
  certification: 'learning',
  custom: 'other',
}

export type GoalStatus = 'active' | 'completed' | 'paused' | 'archived'
export type GoalPriority = 'focus' | 'normal'
export type ProgressMode = 'automatic' | 'manual' | 'checklist'

/**
 * Where automatic progress comes from.
 * applications_applied   — Tracker applications at Applied or later (the user moved or marked them)
 * opportunities_reviewed — Discover opportunities the user saved, hid or prepared
 * resume_finalized       — the linked résumé's bullets that are confirmed or locked
 * interview_practice_sessions — practice sessions the user finished with at least one answer
 * interview_reviews      — interviews with a generated or written review
 * stories_prepared       — Story Bank stories with a confirmed or locked answer
 */
export type ProgressSource = 'applications_applied' | 'opportunities_reviewed' | 'resume_finalized' | 'interview_practice_sessions' | 'interview_reviews' | 'stories_prepared'
export const PROGRESS_SOURCES: readonly ProgressSource[] = ['applications_applied', 'opportunities_reviewed', 'resume_finalized', 'interview_practice_sessions', 'interview_reviews', 'stories_prepared']
export const INTERVIEW_SOURCES: readonly ProgressSource[] = ['interview_practice_sessions', 'interview_reviews', 'stories_prepared']

export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface CareerGoal {
  id: string
  title: string
  description: string
  type: GoalType
  category: GoalCategory
  targetValue: number
  /** Manual progress only; automatic and checklist progress is computed. */
  currentValue: number
  unit: string
  /** Date only, `YYYY-MM-DD`; never converted through UTC. */
  deadline: string
  status: GoalStatus
  priority: GoalPriority
  progressMode: ProgressMode
  progressSource: ProgressSource | ''
  /** Only count applications marked Applied on or after this date (optional). */
  countFrom: string
  linkedEntityType: 'resume' | ''
  linkedEntityId: string
  /** Résumé goals: complete automatically when the linked résumé is fully confirmed/locked. */
  autoComplete: boolean
  checklist: ChecklistItem[]
  /** Market filter for application goals; '' = both. */
  market: Market | ''
  notes: string
  resourceUrl: string
  calendarEventId: string
  /** The Career Brain prompt after completion was answered or dismissed. */
  careerPromptDone: boolean
  createdAt: number
  updatedAt: number
  completedAt: number
}

export type GoalDraft = Omit<CareerGoal, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'calendarEventId' | 'careerPromptDone'>

export const emptyGoal = (): GoalDraft => ({
  title: '',
  description: '',
  type: 'milestone',
  category: 'custom',
  targetValue: 1,
  currentValue: 0,
  unit: '',
  deadline: '',
  status: 'active',
  priority: 'normal',
  progressMode: 'manual',
  progressSource: '',
  countFrom: '',
  linkedEntityType: '',
  linkedEntityId: '',
  autoComplete: false,
  checklist: [],
  market: '',
  notes: '',
  resourceUrl: '',
})

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d)
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d)
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

export function parseGoals(raw: unknown): CareerGoal[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !str(r.title).trim()) return []
    return [
      {
        id: r.id,
        title: str(r.title),
        description: str(r.description),
        type: oneOf(r.type, GOAL_TYPES, 'milestone'),
        category: oneOf(r.category, GOAL_CATEGORIES, 'custom'),
        targetValue: Math.max(1, num(r.targetValue, 1)),
        currentValue: num(r.currentValue, 0),
        unit: str(r.unit),
        deadline: isDate(r.deadline) ? r.deadline : '',
        status: oneOf(r.status, ['active', 'completed', 'paused', 'archived'] as const, 'active'),
        priority: r.priority === 'focus' ? 'focus' : 'normal',
        progressMode: oneOf(r.progressMode, ['automatic', 'manual', 'checklist'] as const, 'manual'),
        progressSource: oneOf(r.progressSource, [...PROGRESS_SOURCES, ''] as const, ''),
        countFrom: isDate(r.countFrom) ? r.countFrom : '',
        linkedEntityType: r.linkedEntityType === 'resume' ? 'resume' : '',
        linkedEntityId: str(r.linkedEntityId),
        autoComplete: r.autoComplete === true,
        checklist: Array.isArray(r.checklist)
          ? r.checklist.flatMap((c: unknown) => {
              const x = c as Record<string, unknown> | null
              return x && typeof x.id === 'string' && str(x.text).trim() ? [{ id: x.id, text: str(x.text), done: x.done === true }] : []
            })
          : [],
        market: isMarket(r.market) ? r.market : '',
        notes: str(r.notes),
        resourceUrl: str(r.resourceUrl),
        calendarEventId: str(r.calendarEventId),
        careerPromptDone: r.careerPromptDone === true,
        createdAt: num(r.createdAt, Date.now()),
        updatedAt: num(r.updatedAt, Date.now()),
        completedAt: num(r.completedAt, 0),
      } satisfies CareerGoal,
    ]
  })
}

// --- Progress --------------------------------------------------------------

export interface ProgressInputs {
  jobs: Job[]
  opportunities: Opportunity[]
  library: ResumeLibrary
  /** Sprint 5: when each real record happened (finished sessions, reviews, prepared stories). */
  interview?: { sessionsEnded: number[]; reviewsAt: number[]; storiesPreparedAt: number[] }
}

export interface GoalProgress {
  current: number
  target: number
  /** Target reached (or all checklist items done). */
  reached: boolean
}

/** Applied means the user moved/marked it to Applied or a later stage — never Saved, Preparing, or an opened link. */
const APPLIED_OR_LATER = new Set(['applied', 'oa', 'interviewing', 'offer', 'rejected'])

export function countApplied(jobs: Job[], market: Market | '', countFrom: string): number {
  return jobs.filter((j) => APPLIED_OR_LATER.has(j.status) && (!market || j.market === market) && (!countFrom || (j.appliedDate && j.appliedDate >= countFrom))).length
}

export function goalProgress(g: CareerGoal, x: ProgressInputs): GoalProgress {
  if (g.progressMode === 'checklist') {
    const done = g.checklist.filter((c) => c.done).length
    return { current: done, target: g.checklist.length, reached: g.checklist.length > 0 && done === g.checklist.length }
  }
  if (g.progressMode === 'automatic') {
    if (g.progressSource === 'applications_applied') {
      const current = countApplied(x.jobs, g.market, g.countFrom)
      return { current, target: g.targetValue, reached: current >= g.targetValue }
    }
    if (g.progressSource === 'opportunities_reviewed') {
      const current = x.opportunities.filter((o) => (!g.market || o.market === g.market) && o.state !== 'new' && o.createdAt >= (g.countFrom ? parseDate(g.countFrom).getTime() : 0)).length
      return { current, target: g.targetValue, reached: current >= g.targetValue }
    }
    if ((INTERVIEW_SOURCES as readonly string[]).includes(g.progressSource)) {
      const from = g.countFrom ? parseDate(g.countFrom).getTime() : 0
      const list = g.progressSource === 'interview_practice_sessions' ? x.interview?.sessionsEnded : g.progressSource === 'interview_reviews' ? x.interview?.reviewsAt : x.interview?.storiesPreparedAt
      const current = (list ?? []).filter((at) => at >= from).length
      return { current, target: g.targetValue, reached: current >= g.targetValue }
    }
    if (g.progressSource === 'resume_finalized') {
      const r = x.library.resumes.find((v) => v.id === g.linkedEntityId)
      const units = r ? allUnits(r.sections).filter((u) => u.text.trim()) : []
      const final = units.filter((u) => u.state === 'confirmed' || u.state === 'locked').length
      return { current: final, target: units.length, reached: units.length > 0 && final === units.length }
    }
  }
  return { current: Math.min(g.currentValue, g.targetValue), target: g.targetValue, reached: g.currentValue >= g.targetValue }
}

/** Plain, transparent status: no predictions. */
export type GoalHealth = 'completed' | 'needs_attention' | 'on_track'
export function goalHealth(g: CareerGoal, p: GoalProgress, today = isoDate(new Date())): GoalHealth {
  if (g.status === 'completed' || p.reached) return 'completed'
  if (g.deadline && g.deadline < today) return 'needs_attention'
  return 'on_track'
}

/** Remaining and an informational per-day pace for quantity goals (days include today and the deadline). */
export function pacing(p: GoalProgress, deadline: string, today = new Date()): { remaining: number; perDay: number; days: number } | null {
  if (!deadline || p.reached) return null
  const start = parseDate(isoDate(today))
  const end = parseDate(deadline)
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
  if (days < 1) return null
  const remaining = Math.max(0, p.target - p.current)
  return { remaining, perDay: Math.round((remaining / days) * 10) / 10, days }
}

/** Should the goal be marked completed now? Manual goals never complete automatically. */
export function shouldAutoComplete(g: CareerGoal, p: GoalProgress): boolean {
  if (g.status !== 'active' || !p.reached) return false
  if (g.progressMode === 'checklist') return true
  if (g.progressMode === 'automatic') return g.progressSource !== 'resume_finalized' || g.autoComplete
  return false
}

/** Dashboard order: focus first, then nearest deadline. */
export function dashboardGoals(goals: CareerGoal[], market?: Market, limit = 3): CareerGoal[] {
  return goals
    .filter((g) => g.status === 'active' && (!market || !g.market || g.market === market))
    .sort((a, b) => (a.priority === b.priority ? (a.deadline || '9999').localeCompare(b.deadline || '9999') : a.priority === 'focus' ? -1 : 1))
    .slice(0, limit)
}

