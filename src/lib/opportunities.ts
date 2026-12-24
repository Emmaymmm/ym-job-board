// Job opportunities: postings the user found or the Job Agent surfaced.
// An Opportunity is not an Application; "Prepare Application" creates a
// tracker Job linked back by id.
import { isMarket, type Market } from './markets'
import { normalizeUrl } from './format'
import { CHINA, inferCountry } from './countries'
import { emptyStudio } from './studio'
import { clampScore } from './score'
import { OpportunityAnalysisSchema, SOURCE_KINDS, VISA_STATES, type OpportunityAnalysisResult, type SearchOpportunity, type SourceKind, type VisaState } from './schemas'
import type { Job } from '../types/job'

export type OpportunityState = 'new' | 'saved' | 'hidden' | 'preparing' | 'applied'

/** How the opportunity got here — kept so the UI never passes off one kind as another. */
export type OpportunityOrigin =
  | 'ai_search' // Claude web search via the local AI server
  | 'agent_import' // JSON pasted back from an external agent ("Copy prompt")
  | 'manual' // entered or pasted by the user
  | 'demo' // sample data for trying the UI

/** 'both' = one Chinese and one English résumé for the same job. */
export type ResumeLanguage = 'en' | 'zh' | 'both' | 'undecided'

export interface MatchAnalysis extends OpportunityAnalysisResult {
  analyzedAt: number
  /** "ai" = Claude; "demo" = local keyword matching, shown as such. */
  engine: 'ai' | 'demo'
}

export interface Opportunity {
  id: string
  market: Market
  title: string
  company: string
  location: string
  salary: string
  source: SourceKind
  /** Display name of the source, e.g. "BOSS直聘", "Grab Careers". */
  sourceName: string
  sourceUrl: string
  postedDate: string
  jd: string
  notes: string
  /** One-line summary (from search results). */
  summary: string
  /** Up to three "why it may fit" lines from the search result. */
  reasons: string[]
  concern: string
  /** Rough 0–100 fit from the search result or analysis; null when unknown. */
  fitEstimate: number | null
  visa: VisaState
  /** Suggested résumé language; the user can override. */
  resumeLanguage: ResumeLanguage
  resumeLanguageSet: boolean
  analysis: MatchAnalysis | null
  origin: OpportunityOrigin
  state: OpportunityState
  /** The tracker Job created by "Prepare Application". */
  applicationId: string
  createdAt: number
  updatedAt: number
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const isSourceKind = (v: unknown): v is SourceKind => (SOURCE_KINDS as readonly unknown[]).includes(v)
const isVisa = (v: unknown): v is VisaState => (VISA_STATES as readonly unknown[]).includes(v)

/** Best guess at the source from a URL or site name. */
export function inferSource(url: string, name = ''): SourceKind {
  const s = `${url} ${name}`.toLowerCase()
  if (/zhipin|boss直聘|boss/.test(s)) return 'boss'
  if (/linkedin|领英/.test(s)) return 'linkedin'
  if (/xiaohongshu|xhslink|小红书/.test(s)) return 'xiaohongshu'
  if (/jobstreet/.test(s)) return 'jobstreet'
  if (/hiredly/.test(s)) return 'hiredly'
  if (/career|careers|jobs\.|官网|招聘官网/.test(s)) return 'official'
  return 'other'
}

/**
 * Outside mainland China → English. In China: a Chinese JD → Chinese, an English JD → English,
 * a JD in both languages → both résumés. No JD yet → undecided.
 * `country` is the job's English country name; without one the region decides.
 */
export function suggestResumeLanguage(market: Market, jd: string, country = ''): ResumeLanguage {
  if (country ? country !== CHINA : market === 'my') return 'en'
  const text = jd.replace(/\s+/g, '')
  if (!text) return 'undecided'
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length
  const latin = (text.match(/[a-zA-Z]/g) ?? []).length
  if (cjk === 0 && latin === 0) return 'undecided'
  // One Chinese character carries about as much as a short English word (~4 letters).
  // A few Chinese words in an English JD (e.g. "Mandarin 普通话") still count as English,
  // and English tool names in a Chinese JD (SQL, Python) still count as Chinese.
  if (cjk * 4 < latin * 0.15) return 'en'
  if (latin < cjk * 4 * 0.35) return 'zh'
  return 'both'
}

function parseAnalysis(raw: unknown): MatchAnalysis | null {
  const parsed = OpportunityAnalysisSchema.safeParse(raw)
  if (!parsed.success) return null
  const r = raw as Record<string, unknown>
  return { ...parsed.data, analyzedAt: typeof r.analyzedAt === 'number' ? r.analyzedAt : Date.now(), engine: r.engine === 'demo' ? 'demo' : 'ai' }
}

function parseOne(r: Record<string, unknown>): Opportunity | null {
  if (typeof r.id !== 'string') return null
  const market = isMarket(r.market) ? r.market : 'cn'
  const title = str(r.title)
  const company = str(r.company)
  if (!title && !company) return null
  const jd = str(r.jd)
  const est = typeof r.fitEstimate === 'number' ? clampScore(r.fitEstimate) : null
  const state = (['new', 'saved', 'hidden', 'preparing', 'applied'] as const).find((s) => s === r.state) ?? 'new'
  return {
    id: r.id,
    market,
    title,
    company,
    location: str(r.location),
    salary: str(r.salary),
    source: isSourceKind(r.source) ? r.source : inferSource(str(r.sourceUrl), str(r.sourceName)),
    sourceName: str(r.sourceName),
    sourceUrl: str(r.sourceUrl),
    postedDate: str(r.postedDate),
    jd,
    notes: str(r.notes),
    summary: str(r.summary),
    reasons: strList(r.reasons).slice(0, 3),
    concern: str(r.concern),
    fitEstimate: est,
    visa: isVisa(r.visa) ? r.visa : 'unknown',
    resumeLanguage: r.resumeLanguage === 'en' || r.resumeLanguage === 'zh' || r.resumeLanguage === 'both' || r.resumeLanguage === 'undecided' ? r.resumeLanguage : suggestResumeLanguage(market, jd, inferCountry(str(r.location))),
    resumeLanguageSet: r.resumeLanguageSet === true,
    analysis: parseAnalysis(r.analysis),
    origin: r.origin === 'agent_import' || r.origin === 'manual' || r.origin === 'demo' ? r.origin : 'ai_search',
    state,
    applicationId: str(r.applicationId),
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
  }
}

/** Discover inbox items saved before Sprint 2 ("leads"). Kept readable so nothing is lost. */
function fromLegacyLead(r: Record<string, unknown>): Opportunity | null {
  const link = str(r.link)
  return parseOne({
    id: r.id,
    market: r.market,
    title: r.role,
    company: r.company,
    location: r.location,
    salary: r.salary,
    sourceName: r.source,
    sourceUrl: link,
    postedDate: r.postedDate,
    summary: r.summary,
    reasons: str(r.matchReason) ? [str(r.matchReason)] : [],
    fitEstimate: r.fitScore,
    state: r.state === 'dismissed' ? 'hidden' : 'new',
    origin: 'ai_search',
    createdAt: r.foundAt,
    updatedAt: r.foundAt,
  })
}

/** Parse stored opportunities; `legacy` is the old leads array, migrated when no opportunities are stored yet. */
export function parseOpportunities(raw: unknown, legacy?: unknown): Opportunity[] {
  if (Array.isArray(raw)) return raw.flatMap((r) => (r && typeof r === 'object' ? (parseOne(r as Record<string, unknown>) ?? []) : []))
  if (Array.isArray(legacy)) return legacy.flatMap((r) => (r && typeof r === 'object' ? (fromLegacyLead(r as Record<string, unknown>) ?? []) : []))
  return []
}

export interface OpportunityDraft {
  market: Market
  title: string
  company: string
  location: string
  salary?: string
  source: SourceKind
  sourceName?: string
  sourceUrl: string
  postedDate: string
  jd: string
  notes: string
}

export function newOpportunity(d: OpportunityDraft, origin: OpportunityOrigin, extra: Partial<Opportunity> = {}): Opportunity {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    salary: '',
    sourceName: '',
    summary: '',
    reasons: [],
    concern: '',
    fitEstimate: null,
    visa: 'unknown',
    resumeLanguage: suggestResumeLanguage(d.market, d.jd, inferCountry(d.location)),
    resumeLanguageSet: false,
    analysis: null,
    state: 'new',
    applicationId: '',
    createdAt: now,
    updatedAt: now,
    ...d,
    sourceUrl: normalizeUrl(d.sourceUrl),
    origin,
    ...extra,
  }
}

export function fromSearchResult(r: SearchOpportunity, origin: 'ai_search' | 'agent_import'): Opportunity {
  return newOpportunity(
    {
      market: r.market,
      title: r.title,
      company: r.company,
      location: r.location,
      salary: r.salary,
      source: r.sourceKind,
      sourceName: r.sourceName,
      sourceUrl: r.sourceUrl,
      postedDate: /^\d{4}-\d{2}-\d{2}$/.test(r.postedDate) ? r.postedDate : '',
      jd: r.jd.trim(),
      notes: '',
    },
    origin,
    { summary: r.summary, reasons: r.reasons.slice(0, 3), concern: r.concern, visa: r.market === 'cn' ? r.visa : 'unknown', fitEstimate: clampScore(r.fitEstimate) },
  )
}

const norm = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')

/** Likely duplicate: same source URL, or same company and title. */
export function findDuplicate(
  item: { company: string; title: string; sourceUrl: string; market: Market },
  pool: Opportunity[],
  ignoreId?: string,
): Opportunity | undefined {
  const url = normalizeUrl(item.sourceUrl).replace(/[?#].*$/, '').replace(/\/$/, '')
  return pool.find((o) => {
    if (o.id === ignoreId) return false
    const ou = o.sourceUrl.replace(/[?#].*$/, '').replace(/\/$/, '')
    if (url && ou && url === ou) return true
    return o.market === item.market && !!item.company.trim() && norm(o.company) === norm(item.company) && norm(o.title) === norm(item.title)
  })
}

/** State shown to the user, following the linked application on the tracker. */
export function displayState(o: Opportunity, jobs: Job[]): OpportunityState {
  if (o.applicationId) {
    const job = jobs.find((j) => j.id === o.applicationId)
    if (job) return job.status === 'wishlist' || job.status === 'preparing' ? 'preparing' : 'applied'
    // The application was deleted on the board.
    return o.state === 'hidden' ? 'hidden' : 'saved'
  }
  return o.state
}

export const isRecommended = (o: Opportunity, state: OpportunityState) => (state === 'new' || state === 'saved') && (o.analysis?.fitEstimate ?? o.fitEstimate ?? 0) >= 70

/** Fields a Job (application) is created with; the JD stays on the opportunity. */
export function applicationFromOpportunity(o: Opportunity): Omit<Job, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    company: o.company,
    role: o.title,
    location: o.location,
    salary: o.salary,
    link: o.sourceUrl,
    status: 'preparing',
    appliedDate: '',
    notes: o.notes,
    jd: '',
    source: o.sourceName || o.source,
    analysis: null,
    market: o.market,
    opportunityId: o.id,
    // Preparing an opportunity is the user's approval: the Studio tailors its résumé(s) once, on opening.
    studio: { ...emptyStudio(), autoTailor: true },
  }
}
