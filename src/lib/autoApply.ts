// One-tap apply. Tapping "Apply for me" on a job (on the phone or the computer) asks for a
// résumé tailored to that JD; the user then reviews it and confirms. Only a confirmed
// application is submitted, by Claude working in the browser on the user's computer.
// On sites whose terms forbid bots (LinkedIn, JobStreet, BOSS直聘…), Claude fills the form and
// the user presses Submit. Nothing in this app submits anything by itself.

export type ApplySite = 'company' | 'mcf' | 'linkedin' | 'jobstreet' | 'boss' | 'hiredly' | 'xiaohongshu' | 'other'

/**
 * tailoring → review (waiting for the user) → confirmed (queued for the computer)
 * → submitted, or needs_you (Claude filled it and the user submits, or Claude got stuck).
 */
export type ApplyState = 'tailoring' | 'review' | 'confirmed' | 'needs_you' | 'submitted'
export const APPLY_STATES: readonly ApplyState[] = ['tailoring', 'review', 'confirmed', 'needs_you', 'submitted']

export interface AutoApply {
  state: ApplyState
  site: ApplySite
  /** Who presses the final Submit: Claude, or the user (sites that forbid automation). */
  submitBy: 'claude' | 'you'
  requestedAt: number
  /** When the user confirmed; 0 before. Confirming is what allows Claude to submit. */
  confirmedAt: number
  submittedAt: number
  /** Why it waits for the user, or what went wrong, in plain words. */
  note: string
  updatedAt: number
}

/** The site the application is submitted on, from the job's link (and source name). */
export function applySiteOf(url: string, source = ''): ApplySite {
  const s = `${url} ${source}`.toLowerCase()
  if (/mycareersfuture/.test(s)) return 'mcf'
  if (/linkedin|领英/.test(s)) return 'linkedin'
  if (/jobstreet|jobsdb|seek\.com/.test(s)) return 'jobstreet'
  if (/zhipin|boss直聘/.test(s)) return 'boss'
  if (/hiredly/.test(s)) return 'hiredly'
  if (/xiaohongshu|xhslink|小红书/.test(s)) return 'xiaohongshu'
  if (/greenhouse\.io|lever\.co|ashbyhq|workday|smartrecruiters|workable|successfactors|taleo|icims|career|careers|jobs\./.test(s)) return 'company'
  return 'other'
}

/**
 * Company career pages and MyCareersFuture: Claude submits after the user confirms.
 * LinkedIn §8.2 and JobStreet 9(b) forbid bots, BOSS直聘 and Xiaohongshu are chats, and
 * Hiredly's rules are unchecked: there Claude fills in and the user submits.
 */
export const SUBMIT_BY: Record<ApplySite, AutoApply['submitBy']> = {
  company: 'claude',
  mcf: 'claude',
  other: 'claude',
  linkedin: 'you',
  jobstreet: 'you',
  boss: 'you',
  hiredly: 'you',
  xiaohongshu: 'you',
}

export function newAutoApply(url: string, source = ''): AutoApply {
  const site = applySiteOf(url, source)
  const now = Date.now()
  return { state: 'tailoring', site, submitBy: SUBMIT_BY[site], requestedAt: now, confirmedAt: 0, submittedAt: 0, note: '', updatedAt: now }
}

const SITES: readonly ApplySite[] = ['company', 'mcf', 'linkedin', 'jobstreet', 'boss', 'hiredly', 'xiaohongshu', 'other']

export function parseAutoApply(raw: unknown): AutoApply | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  if (!(APPLY_STATES as readonly unknown[]).includes(r.state)) return undefined
  const site = (SITES as readonly unknown[]).includes(r.site) ? (r.site as ApplySite) : 'other'
  const num = (v: unknown) => (typeof v === 'number' ? v : 0)
  return {
    state: r.state as ApplyState,
    site,
    submitBy: r.submitBy === 'you' ? 'you' : SUBMIT_BY[site],
    requestedAt: num(r.requestedAt),
    confirmedAt: num(r.confirmedAt),
    submittedAt: num(r.submittedAt),
    note: typeof r.note === 'string' ? r.note : '',
    updatedAt: num(r.updatedAt),
  }
}
