// Search feedback: structured signals from how the user treats opportunities.
// Recent feedback is passed to searches; repeated explicit feedback becomes a
// Learning Proposal the user must accept — preferences are never rewritten silently.
import type { Market } from './markets'
import type { Bucket, KeywordProposal } from './strategy'

export type FeedbackKind = 'save' | 'hide' | 'prepare' | 'open_source' | 'explicit'
export const FEEDBACK_TAGS = ['too_sales', 'too_technical', 'more_like_this', 'company_type', 'wrong_location'] as const
export type FeedbackTag = (typeof FEEDBACK_TAGS)[number]

export interface FeedbackSignal {
  id: string
  market: Market
  opportunityId: string
  kind: FeedbackKind
  tag: FeedbackTag | ''
  /** Short description of the job, so the signal still reads well later. */
  label: string
  createdAt: number
}

const isTag = (v: unknown): v is FeedbackTag => (FEEDBACK_TAGS as readonly unknown[]).includes(v)
const KINDS: readonly FeedbackKind[] = ['save', 'hide', 'prepare', 'open_source', 'explicit']

export function parseFeedback(raw: unknown): FeedbackSignal[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) =>
    r && typeof r.id === 'string' && (r.market === 'cn' || r.market === 'my') && KINDS.includes(r.kind)
      ? [{ id: r.id, market: r.market, opportunityId: String(r.opportunityId ?? ''), kind: r.kind, tag: isTag(r.tag) ? r.tag : '', label: String(r.label ?? ''), createdAt: Number(r.createdAt) || Date.now() }]
      : [],
  )
}

const RECENT_MS = 30 * 86_400_000

const TAG_TEXT: Record<FeedbackTag, string> = {
  too_sales: 'too sales-heavy',
  too_technical: 'too technical',
  more_like_this: 'more like this',
  company_type: 'not interested in this company type',
  wrong_location: 'good role but wrong location',
}

/** Recent feedback for the search prompt, e.g. `Hidden: "Sales Manager — X" (too sales-heavy)`. */
export function feedbackForPrompt(signals: FeedbackSignal[], market: Market): string[] {
  const cutoff = Date.now() - RECENT_MS
  return signals
    .filter((s) => s.market === market && s.createdAt > cutoff && (s.kind === 'explicit' || s.kind === 'hide' || s.kind === 'save' || s.kind === 'prepare'))
    .slice(-20)
    .map((s) => {
      const verb = { save: 'Saved', hide: 'Hidden', prepare: 'Preparing application for', explicit: 'Feedback on', open_source: 'Opened' }[s.kind]
      return `${verb}: "${s.label}"${s.tag ? ` (${TAG_TEXT[s.tag]})` : ''}`
    })
}

/** Proposed strategy changes when the same explicit feedback repeats (3+ times in 30 days). */
const LEARNING: Partial<Record<FeedbackTag, { text: Record<Market, string>; bucket: Bucket }>> = {
  too_sales: { text: { cn: '纯销售', my: 'Pure Sales' }, bucket: 'avoid' },
  too_technical: { text: { cn: '纯研发', my: 'Pure Software Engineering' }, bucket: 'avoid' },
}

export function learningProposals(signals: FeedbackSignal[], market: Market): Array<Omit<KeywordProposal, 'id'> & { count: number; tag: FeedbackTag }> {
  const cutoff = Date.now() - RECENT_MS
  const counts = new Map<FeedbackTag, number>()
  for (const s of signals) if (s.market === market && s.kind === 'explicit' && s.tag && s.createdAt > cutoff) counts.set(s.tag, (counts.get(s.tag) ?? 0) + 1)
  return [...counts.entries()].flatMap(([tag, count]) => {
    const rule = LEARNING[tag]
    return rule && count >= 3 ? [{ text: rule.text[market], bucket: rule.bucket, reason: TAG_TEXT[tag], from: 'feedback' as const, count, tag }] : []
  })
}
