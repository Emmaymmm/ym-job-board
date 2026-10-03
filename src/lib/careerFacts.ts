// Career Facts: the structured, shared source of truth in the Career Brain.
// Facts are language-neutral statements; résumé wording in each language is
// a separate layer that links back to facts by id.
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export type FactCategory = 'experience' | 'project' | 'skill' | 'education' | 'achievement' | 'other'
export const FACT_CATEGORIES: readonly FactCategory[] = ['experience', 'project', 'skill', 'education', 'achievement', 'other']

/**
 * How a fact entered the Career Brain. Bulk extraction is the baseline and
 * never triggers résumé update alerts; individually confirmed facts do.
 */
export type FactOrigin = 'profile_extract' | 'manual' | 'studio' | 'interview'

export interface CareerFact {
  id: string
  category: FactCategory
  /** Company, project or school the fact belongs to. */
  subject: string
  text: string
  origin: FactOrigin
  /** Where it was confirmed from, e.g. "story:<id>" for an interview Story Deep Dive. */
  sourceRef?: string
  /** Track the fact was confirmed for, if it came from a specific résumé. */
  trackHint: string
  createdAt: number
  updatedAt: number
}

/** A possible new fact awaiting the user's confirmation — never canonical until confirmed. */
export interface FactProposal {
  id: string
  text: string
  category: FactCategory
  subject: string
  /** Where it was noticed, e.g. an application id. */
  context: string
  /** Résumé unit to link once confirmed. */
  unitRef: { resumeId: string; unitId: string } | null
  trackHint: string
  createdAt: number
}

export interface CareerFactsState {
  facts: CareerFact[]
  proposals: FactProposal[]
}

const isCategory = (v: unknown): v is FactCategory => (FACT_CATEGORIES as readonly unknown[]).includes(v)

export function parseCareerFacts(raw: unknown): CareerFactsState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const facts = Array.isArray(r.facts)
    ? r.facts.flatMap((f) =>
        f && typeof f.id === 'string' && str(f.text).trim()
          ? [
              {
                id: f.id,
                category: isCategory(f.category) ? f.category : 'other',
                subject: str(f.subject),
                text: str(f.text),
                origin: f.origin === 'manual' || f.origin === 'studio' || f.origin === 'interview' ? f.origin : 'profile_extract',
                ...(typeof f.sourceRef === 'string' && f.sourceRef ? { sourceRef: f.sourceRef } : {}),
                trackHint: str(f.trackHint),
                createdAt: Number(f.createdAt) || Date.now(),
                updatedAt: Number(f.updatedAt) || Date.now(),
              } satisfies CareerFact,
            ]
          : [],
      )
    : []
  const proposals = Array.isArray(r.proposals)
    ? r.proposals.flatMap((p) =>
        p && typeof p.id === 'string' && str(p.text).trim()
          ? [
              {
                id: p.id,
                text: str(p.text),
                category: isCategory(p.category) ? p.category : 'other',
                subject: str(p.subject),
                context: str(p.context),
                unitRef: p.unitRef && typeof p.unitRef.resumeId === 'string' && typeof p.unitRef.unitId === 'string' ? { resumeId: p.unitRef.resumeId, unitId: p.unitRef.unitId } : null,
                trackHint: str(p.trackHint),
                createdAt: Number(p.createdAt) || Date.now(),
              } satisfies FactProposal,
            ]
          : [],
      )
    : []
  return { facts, proposals }
}

export function newFact(d: Pick<CareerFact, 'category' | 'subject' | 'text'> & Partial<Pick<CareerFact, 'origin' | 'trackHint'>>): CareerFact {
  const now = Date.now()
  return { id: crypto.randomUUID(), origin: 'manual', trackHint: '', createdAt: now, updatedAt: now, ...d, text: d.text.trim(), subject: d.subject.trim() }
}

// --- Matching (deterministic; used by demo mode and to pick relevant context) ---

const tokens = (s: string) =>
  new Set(
    (s.toLowerCase().match(/[a-z0-9+#.]+|[一-鿿]/g) ?? []).filter((t) => t.length > 1 || /[一-鿿]/.test(t)),
  )

/** Share of `a`'s tokens found in `b` (0–1). Literal only: it cannot match 产品 with "product". */
export function overlap(a: string, b: string): number {
  const ta = tokens(a)
  if (!ta.size) return 0
  const tb = tokens(b)
  let n = 0
  for (const t of ta) if (tb.has(t)) n++
  return n / ta.size
}

/** The facts most related to some text, for focused AI context. */
export function relevantFacts(facts: CareerFact[], text: string, limit = 25): CareerFact[] {
  if (facts.length <= limit) return facts
  return [...facts]
    .map((f) => ({ f, score: overlap(`${f.subject} ${f.text}`, text) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.f)
}

export const factLine = (f: CareerFact) => `[${f.id}] (${f.category}${f.subject ? ` · ${f.subject}` : ''}) ${f.text}`
