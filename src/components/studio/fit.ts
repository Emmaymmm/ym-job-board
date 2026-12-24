import type { Opportunity } from '../../lib/opportunities'
import type { JdAnalysis } from '../../lib/studio'

/** One place to read "how well do I fit this job", whichever analysis exists. */
export interface FitView {
  /** Rough 0–100 estimate; null when nothing can be said yet. */
  score: number | null
  /** Who made it: Claude, the local keyword matcher (no API key), or the Discover search. */
  engine: 'ai' | 'demo'
  from: 'studio' | 'discover'
  summary: string
  strong: string[]
  partial: string[]
  gaps: string[]
  unknowns: string[]
}

const cut = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s)
const evidence = (x: { requirement: string; evidence: string }) => (x.evidence ? `${x.requirement} — “${cut(x.evidence)}”` : x.requirement)

/** Share of requirements with matching experience, partial matches counting half. */
export function estimateFit(a: Pick<JdAnalysis, 'strong' | 'partial' | 'gaps' | 'unknowns' | 'engine'>): number | null {
  // The keyword matcher puts unmatched requirements under unknowns; Claude puts things the JD doesn't say there.
  const total = a.strong.length + a.partial.length + a.gaps.length + (a.engine === 'demo' ? a.unknowns.length : 0)
  if (!total) return null
  return Math.round((100 * (a.strong.length + 0.5 * a.partial.length)) / total)
}

export function fitView(analysis: JdAnalysis | null, opp: Opportunity | undefined): FitView | null {
  const fromStudio = (a: JdAnalysis): FitView => ({
    score: opp?.analysis?.fitEstimate ?? opp?.fitEstimate ?? estimateFit(a),
    engine: a.engine,
    from: 'studio',
    // The local matcher's "summary" is only the JD's first line; not worth showing.
    summary: a.engine === 'ai' ? a.roleSummary : '',
    strong: a.strong.map(evidence),
    partial: a.partial.map(evidence),
    gaps: a.gaps.map((g) => (g.note ? `${g.requirement} — ${g.note}` : g.requirement)),
    unknowns: a.unknowns,
  })
  // Claude's own analysis first; a Discover analysis beats the local keyword matcher.
  if (analysis?.engine === 'ai') return fromStudio(analysis)
  const d = opp?.analysis
  if (d && (d.engine === 'ai' || !analysis))
    return { score: d.fitEstimate ?? opp?.fitEstimate ?? null, engine: d.engine, from: 'discover', summary: d.roleSummary, strong: d.strong, partial: d.partial, gaps: d.gaps, unknowns: d.unknowns }
  if (analysis) return fromStudio(analysis)
  if (opp && (opp.reasons.length || opp.fitEstimate !== null))
    return { score: opp.fitEstimate, engine: 'ai', from: 'discover', summary: opp.summary, strong: opp.reasons, partial: [], gaps: opp.concern ? [opp.concern] : [], unknowns: [] }
  return null
}
