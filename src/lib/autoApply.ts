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
  /**
   * Who tailors: the app itself (an Anthropic API key is set), or Claude's scheduled run
   * (no key), which reads `request` from the synced data and answers in CLAUDE_RESULTS_KEY.
   */
  tailorBy?: 'app' | 'claude'
  request?: TailorRequestSpec
}

/** What the scheduled run needs to tailor without the Studio: languages and the base résumé of each. */
export interface TailorRequestSpec {
  langs: ('en' | 'zh')[]
  bases: Partial<Record<'en' | 'zh', string>>
  trackId: string
  /**
   * The base's current content as tailoring lines, with position ids (exp-0, exp-0-1, skill-2…)
   * that stay valid for the copy made later. What the scheduled run reads.
   */
  inputs?: Partial<Record<'en' | 'zh', TailorLines>>
}

export interface TailorLines {
  editable: string[]
  protectedUnits: string[]
  entries: { experience: string[]; projects: string[] }
}

type Sections = {
  summary: { id: string }
  experience: { id: string; units: { id: string }[] }[]
  projects: { id: string; units: { id: string }[] }[]
  education: { id: string; units: { id: string }[] }[]
  skills: { id: string }[]
}
const SHORT = { experience: 'exp', projects: 'proj', education: 'edu' } as const

/** Position id → real id, for every entry and unit, in a fixed walk order. */
export function positionIds(s: Sections): Map<string, string> {
  const m = new Map<string, string>([['summary', s.summary.id]])
  for (const k of ['experience', 'projects', 'education'] as const)
    s[k].forEach((e, i) => {
      m.set(`${SHORT[k]}-${i}`, e.id)
      e.units.forEach((u, j) => m.set(`${SHORT[k]}-${i}-${j}`, u.id))
    })
  s.skills.forEach((u, i) => m.set(`skill-${i}`, u.id))
  return m
}

/** The same sections with position ids in place of real ones. */
export function withPositionIds<T extends Sections>(s: T): T {
  return {
    ...s,
    summary: { ...s.summary, id: 'summary' },
    ...Object.fromEntries(
      (['experience', 'projects', 'education'] as const).map((k) => [k, s[k].map((e, i) => ({ ...e, id: `${SHORT[k]}-${i}`, units: e.units.map((u, j) => ({ ...u, id: `${SHORT[k]}-${i}-${j}` })) }))]),
    ),
    skills: s.skills.map((u, i) => ({ ...u, id: `skill-${i}` })),
  } as T
}

/** Written only by Claude's scheduled run (synced down, never uploaded by the app). */
export const CLAUDE_RESULTS_KEY = 'ym-job-board:claude-results'

/** One tailoring answer from the scheduled run, for one application and language. */
export interface ClaudeResult {
  id: string
  jobId: string
  /** The request it answers (autoApply.requestedAt), so an old answer never lands on a new request. */
  requestedAt: number
  language: 'en' | 'zh'
  baseResumeId: string
  result: {
    strategy: string
    experienceOrder: string[]
    projectOrder: string[]
    rewrites: { unitId: string; text: string; reason: string; requirement: string }[]
    deemphasize: { unitId: string; reason: string }[]
    missingFacts: { factId: string; reason: string }[]
    sectionMoves?: { entryId: string; to: 'experience' | 'projects'; subheading: string }[]
  }
  createdAt: number
}

export function parseClaudeResults(raw: unknown): ClaudeResult[] {
  if (!Array.isArray(raw)) return []
  const arr = (v: unknown) => (Array.isArray(v) ? v : [])
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  return raw.flatMap((r) => {
    if (!r || typeof r !== 'object' || typeof r.jobId !== 'string' || (r.language !== 'en' && r.language !== 'zh') || !r.result) return []
    const x = r.result
    return [
      {
        id: str(r.id) || `${r.jobId}:${r.language}:${r.requestedAt}`,
        jobId: r.jobId,
        requestedAt: Number(r.requestedAt) || 0,
        language: r.language,
        baseResumeId: str(r.baseResumeId),
        result: {
          strategy: str(x.strategy),
          experienceOrder: arr(x.experienceOrder).filter((v: unknown) => typeof v === 'string'),
          projectOrder: arr(x.projectOrder).filter((v: unknown) => typeof v === 'string'),
          rewrites: arr(x.rewrites).filter((w: { unitId?: unknown; text?: unknown }) => typeof w?.unitId === 'string' && typeof w?.text === 'string').map((w: Record<string, unknown>) => ({ unitId: str(w.unitId), text: str(w.text), reason: str(w.reason), requirement: str(w.requirement) })),
          deemphasize: [],
          missingFacts: [],
          sectionMoves: arr(x.sectionMoves)
            .filter((m: Record<string, unknown>) => typeof m?.entryId === 'string' && (m.to === 'experience' || m.to === 'projects'))
            .map((m: Record<string, unknown>) => ({ entryId: str(m.entryId), to: m.to as 'experience' | 'projects', subheading: str(m.subheading) })),
        },
        createdAt: Number(r.createdAt) || 0,
      } satisfies ClaudeResult,
    ]
  })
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
    ...(r.tailorBy === 'claude' || r.tailorBy === 'app' ? { tailorBy: r.tailorBy } : {}),
    ...(parseRequest(r.request) ? { request: parseRequest(r.request) } : {}),
  }
}

function parseRequest(raw: unknown): TailorRequestSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const langs = Array.isArray(r.langs) ? r.langs.filter((l): l is 'en' | 'zh' => l === 'en' || l === 'zh') : []
  if (!langs.length) return undefined
  const b = r.bases && typeof r.bases === 'object' ? (r.bases as Record<string, unknown>) : {}
  const bases = Object.fromEntries(langs.filter((l) => typeof b[l] === 'string' && b[l]).map((l) => [l, b[l] as string]))
  const inp = r.inputs && typeof r.inputs === 'object' ? (r.inputs as Record<string, unknown>) : {}
  const lines = (v: unknown): TailorLines | null => {
    if (!v || typeof v !== 'object') return null
    const x = v as Record<string, unknown>
    const strs = (a: unknown) => (Array.isArray(a) ? a.filter((t): t is string => typeof t === 'string') : [])
    const e = (x.entries && typeof x.entries === 'object' ? x.entries : {}) as Record<string, unknown>
    return { editable: strs(x.editable), protectedUnits: strs(x.protectedUnits), entries: { experience: strs(e.experience), projects: strs(e.projects) } }
  }
  const inputs = Object.fromEntries(langs.flatMap((l) => (lines(inp[l]) ? [[l, lines(inp[l])!]] : [])))
  return { langs, bases, trackId: typeof r.trackId === 'string' ? r.trackId : '', ...(Object.keys(inputs).length ? { inputs } : {}) }
}
