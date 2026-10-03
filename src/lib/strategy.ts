// Search Strategy: what the Job Agent searches for, per market, visible and
// editable. Shared Career Brain (Profile); market-specific search wording.
import type { Market } from './markets'
import type { StrategyContext } from './schemas'

export type Bucket = 'active' | 'exploring' | 'avoid'
export const BUCKETS: readonly Bucket[] = ['active', 'exploring', 'avoid']

export interface StrategyTerm {
  id: string
  text: string
  bucket: Bucket
}

export interface KeywordProposal {
  id: string
  text: string
  /** Where the proposal suggests putting it. */
  bucket: Bucket
  reason: string
  /** "agent" = from the Job Agent (Claude or demo rules); "feedback" = learned from repeated feedback. */
  from: 'agent' | 'feedback'
}

export interface MarketStrategy {
  targetRoles: string[]
  terms: StrategyTerm[]
  locations: string[]
  proposals: KeywordProposal[]
  /** Source id → last time an AI search included it as a preferred source. */
  lastSearched: Record<string, number>
}

export type SearchStrategy = Record<Market, MarketStrategy>

const emptyMarket = (): MarketStrategy => ({ targetRoles: [], terms: [], locations: [], proposals: [], lastSearched: {} })
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [])
const isBucket = (v: unknown): v is Bucket => v === 'active' || v === 'exploring' || v === 'avoid'

function parseMarket(raw: unknown): MarketStrategy {
  if (!raw || typeof raw !== 'object') return emptyMarket()
  const r = raw as Record<string, unknown>
  const terms = Array.isArray(r.terms)
    ? r.terms.flatMap((t) => (t && typeof t.text === 'string' && t.text.trim() && isBucket(t.bucket) ? [{ id: typeof t.id === 'string' ? t.id : crypto.randomUUID(), text: t.text, bucket: t.bucket }] : []))
    : []
  const proposals = Array.isArray(r.proposals)
    ? r.proposals.flatMap((p) =>
        p && typeof p.text === 'string' && isBucket(p.bucket)
          ? [{ id: typeof p.id === 'string' ? p.id : crypto.randomUUID(), text: p.text, bucket: p.bucket, reason: typeof p.reason === 'string' ? p.reason : '', from: p.from === 'feedback' ? ('feedback' as const) : ('agent' as const) }]
          : [],
      )
    : []
  const last = r.lastSearched && typeof r.lastSearched === 'object' ? (r.lastSearched as Record<string, unknown>) : {}
  return {
    targetRoles: strList(r.targetRoles),
    terms,
    locations: strList(r.locations),
    proposals,
    lastSearched: Object.fromEntries(Object.entries(last).filter(([, v]) => typeof v === 'number')) as Record<string, number>,
  }
}

export function parseStrategy(raw: unknown): SearchStrategy {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { cn: parseMarket(r.cn), my: parseMarket(r.my) }
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Add a term, or move it if it already exists in another bucket. */
export function upsertTerm(s: MarketStrategy, text: string, bucket: Bucket): MarketStrategy {
  const t = text.trim()
  if (!t) return s
  const existing = s.terms.find((x) => same(x.text, t))
  const terms = existing ? s.terms.map((x) => (x.id === existing.id ? { ...x, bucket } : x)) : [...s.terms, { id: crypto.randomUUID(), text: t, bucket }]
  return { ...s, terms, proposals: s.proposals.filter((p) => !same(p.text, t)) }
}

export function addUnique(list: string[], items: string[]): string[] {
  const out = [...list]
  for (const i of items.map((x) => x.trim()).filter(Boolean)) if (!out.some((x) => same(x, i))) out.push(i)
  return out
}

/** Add proposals the user hasn't already got as terms or proposals. */
export function addProposals(s: MarketStrategy, items: Array<Omit<KeywordProposal, 'id'>>): MarketStrategy {
  const fresh = items.filter((p) => !s.terms.some((t) => same(t.text, p.text)) && !s.proposals.some((x) => same(x.text, p.text)))
  return { ...s, proposals: [...s.proposals, ...fresh.map((p) => ({ ...p, id: crypto.randomUUID() }))] }
}

export function toContext(s: MarketStrategy): StrategyContext {
  const pick = (b: Bucket) => s.terms.filter((t) => t.bucket === b).map((t) => t.text)
  return { targetRoles: s.targetRoles, active: pick('active'), exploring: pick('exploring'), avoid: pick('avoid'), locations: s.locations }
}

export const isStrategyEmpty = (s: MarketStrategy) => !s.targetRoles.length && !s.terms.length && !s.locations.length

/** Discover search text saved before Sprint 2, per market; used to prefill the command bar. */
export function parseCriteria(raw: unknown): Record<Market, string> {
  if (typeof raw === 'string') return { cn: raw, my: raw }
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { cn: typeof r.cn === 'string' ? r.cn : '', my: typeof r.my === 'string' ? r.my : '' }
}
