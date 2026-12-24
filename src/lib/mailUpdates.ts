// What Claude's scheduled run found in the user's job emails (CLAUDE_MAIL_KEY, synced down from the
// data repository, file data/claude-mail-updates.json): confirmations, tests, interviews, rejections
// and offers, each matched to an application or marked as new or unsure. The app never writes that key.
//
// Rules, so an email never undoes the user's own work:
// - each entry is used once (MAIL_DONE_KEY remembers it, also after the job is deleted);
// - a status only moves forward (applied → assessment → interviewing → offer), or to "rejected";
// - only empty fields are filled (applied date, next step); notes, JD and links are never changed;
// - an "unsure" entry changes nothing until the user picks the application or adds it.
import type { Job, JobInput, StageId } from '../types/job'
import { isStageId } from './stages'

export const CLAUDE_MAIL_KEY = 'ym-job-board:claude-mail-updates'
/** Written by the app: what happened to each entry (synced, so other devices don't redo it). */
export const MAIL_DONE_KEY = 'ym-job-board:mail-updates-done'

export type MailMatch = 'sure' | 'new' | 'unsure'

export interface MailEvent {
  type: 'interview' | 'assessment' | 'deadline'
  /** `YYYY-MM-DD` */
  date: string
  /** `HH:mm`, local to the user; '' when the email gives no time. */
  time: string
}

export interface MailUpdate {
  /** Stable id from the run (mailbox, thread and kind), so the same email is never used twice. */
  id: string
  /** The application it belongs to, when the run is sure. */
  jobId: string
  match: MailMatch
  /** Applications it could be, for an unsure entry. */
  candidates: string[]
  company: string
  role: string
  location: string
  country: string
  /** Where the application was sent (e.g. "LinkedIn", "Jobstreet", "Company site"). */
  source: string
  /** The stage this email shows. */
  stage: StageId
  appliedDate: string
  /** Date of the latest email, `YYYY-MM-DD`. */
  mailDate: string
  event: MailEvent | null
  /** One short line for the user, e.g. "12/14 15:00 面试，等结果". Never the email itself. */
  note: string
  /** Which inbox it came from, shown as a hint (e.g. "work-inbox"). */
  mailbox: string
  at: number
}

export type MailAction = 'applied' | 'added' | 'linked' | 'ignored' | 'undone'

export interface MailDone {
  action: MailAction
  at: number
  jobId: string
  /** The status before the update, so it can be undone. */
  prevStatus?: StageId
  prevAppliedDate?: string
  /** The next step the update wrote, so undo only clears it while it is unchanged. */
  setNextAction?: string
}

export type MailDoneMap = Record<string, MailDone>

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const isoDay = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')

export function parseMailUpdates(raw: unknown): MailUpdate[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { entries?: unknown }).entries) ? (raw as { entries: unknown[] }).entries : []
  return list.flatMap((e) => {
    if (!e || typeof e !== 'object') return []
    const r = e as Record<string, unknown>
    const id = str(r.id)
    const stage = r.stage
    if (!id || !isStageId(stage) || !str(r.company)) return []
    const jobId = str(r.jobId)
    const match: MailMatch = r.match === 'new' ? 'new' : r.match === 'sure' && jobId ? 'sure' : 'unsure'
    const ev = r.event && typeof r.event === 'object' ? (r.event as Record<string, unknown>) : null
    const evType = ev?.type
    const event: MailEvent | null =
      ev && isoDay(ev.date) && (evType === 'interview' || evType === 'assessment' || evType === 'deadline')
        ? { type: evType, date: isoDay(ev.date), time: /^\d{2}:\d{2}$/.test(str(ev.time)) ? str(ev.time) : '' }
        : null
    return [
      {
        id,
        jobId,
        match,
        candidates: Array.isArray(r.candidates) ? r.candidates.filter((c): c is string => typeof c === 'string') : [],
        company: str(r.company),
        role: str(r.role),
        location: str(r.location),
        country: str(r.country),
        source: str(r.source),
        stage,
        appliedDate: isoDay(r.appliedDate),
        mailDate: isoDay(r.mailDate),
        event,
        note: str(r.note).slice(0, 200),
        mailbox: str(r.mailbox),
        at: Number(r.at) || 0,
      },
    ]
  })
}

export function parseMailDone(raw: unknown): MailDoneMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: MailDoneMap = {}
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue
    const r = v as Record<string, unknown>
    const action = r.action
    if (action !== 'applied' && action !== 'added' && action !== 'linked' && action !== 'ignored' && action !== 'undone') continue
    out[id] = {
      action,
      at: Number(r.at) || 0,
      jobId: str(r.jobId),
      ...(isStageId(r.prevStatus) ? { prevStatus: r.prevStatus } : {}),
      ...(typeof r.prevAppliedDate === 'string' ? { prevAppliedDate: r.prevAppliedDate } : {}),
      ...(typeof r.setNextAction === 'string' ? { setNextAction: r.setNextAction } : {}),
    }
  }
  return out
}

/** Forward order of the pipeline. "rejected" is reached from any stage before an offer. */
const RANK: Record<StageId, number> = { wishlist: 0, preparing: 1, applied: 2, oa: 3, interviewing: 4, offer: 5, rejected: 6 }

/** Whether an email showing `next` may move a job that is at `current`. Never backwards, never out of an offer or a rejection. */
export function movesForward(current: StageId, next: StageId): boolean {
  if (current === 'offer' || current === 'rejected') return false
  if (next === 'rejected') return true
  return RANK[next] > RANK[current]
}

const pad = (n: number) => String(n).padStart(2, '0')
/** "12/14 15:00" */
export const shortWhen = (e: MailEvent) => `${Number(e.date.slice(5, 7))}/${Number(e.date.slice(8, 10))}${e.time ? ` ${e.time}` : ''}`

/** A next step from an upcoming event, e.g. "面试 12/17 10:00". Empty for a past one. */
export function nextStepFor(u: MailUpdate, lang: 'en' | 'zh', today: string): string {
  if (!u.event || u.event.date < today) return ''
  const label = { interview: { en: 'Interview', zh: '面试' }, assessment: { en: 'Assessment', zh: '笔试/测评' }, deadline: { en: 'Deadline', zh: '截止' } }[u.event.type][lang]
  return `${label} ${shortWhen(u.event)}`
}

/** What an entry changes on a job: empty when nothing (the user's own data wins). */
export function mailPatch(job: Job, u: MailUpdate, nextStep: string): Partial<JobInput> {
  const patch: Partial<JobInput> = {}
  if (movesForward(job.status, u.stage)) patch.status = u.stage
  const reached = patch.status ?? job.status
  // The date the application was sent; a later email's own date is only used for a confirmation.
  const sent = u.appliedDate || (u.stage === 'applied' ? u.mailDate : '')
  if (!job.appliedDate && sent && RANK[reached] >= RANK.applied) patch.appliedDate = sent
  if (nextStep && !job.nextAction?.trim()) patch.nextAction = nextStep
  return patch
}

/** A new application from an entry the run marked as new (or the user chose to add). */
export function jobFromMail(u: MailUpdate, nextStep: string): JobInput {
  const applied = RANK[u.stage] >= RANK.applied
  return {
    company: u.company,
    role: u.role,
    location: u.location,
    salary: '',
    link: '',
    status: u.stage,
    appliedDate: applied ? u.appliedDate || (u.stage === 'applied' ? u.mailDate : '') : '',
    notes: u.note,
    jd: '',
    source: u.source || 'Email',
    analysis: null,
    market: 'my',
    ...(u.country ? { country: u.country } : {}),
    ...(nextStep ? { nextAction: nextStep } : {}),
  }
}

/** The undo for an applied update: puts back only what the update changed and the user hasn't changed since. */
export function undoPatch(job: Job, u: MailUpdate, done: MailDone): Partial<JobInput> {
  const patch: Partial<JobInput> = {}
  if (done.prevStatus && job.status === u.stage) patch.status = done.prevStatus
  if (done.prevAppliedDate !== undefined && job.appliedDate === (u.appliedDate || u.mailDate)) patch.appliedDate = done.prevAppliedDate
  if (done.setNextAction && job.nextAction === done.setNextAction) patch.nextAction = ''
  return patch
}

export const todayLocal = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
