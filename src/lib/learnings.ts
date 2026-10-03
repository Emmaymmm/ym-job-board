// Interview learnings. Every reviewed answer yields observations (issues).
// A single answer is only a session observation; a recurring pattern needs
// repeated evidence across several answers and contexts. Patterns become
// Playbook proposals, applied only when the user accepts.
import { ISSUE_KEYS, type IssueKey } from './schemas'
import type { PracticeState } from './practice'
import type { InterviewReview } from './interviewReview'

export interface Observation {
  /** "a:<attemptId>" for practice, "r:<reviewId>:<index>" for a real interview. */
  id: string
  issue: IssueKey
  /** Interview id, or "practice:<sessionId>". */
  context: string
  source: 'practice' | 'interview'
  question: string
  at: number
}

export interface Pattern {
  issue: IssueKey
  evidence: Observation[]
  contexts: number
  interviews: number
  answers: number
}

/** Minimum evidence for a recurring pattern. */
export const PATTERN_MIN_ANSWERS = 3
export const PATTERN_MIN_CONTEXTS = 2

export function collectObservations(practice: PracticeState, reviews: InterviewReview[]): Observation[] {
  const out: Observation[] = []
  for (const a of practice.attempts)
    for (const issue of a.feedback?.issues ?? []) out.push({ id: `a:${a.id}`, issue, context: a.interviewId || `practice:${a.sessionId}`, source: 'practice', question: '', at: a.createdAt })
  for (const r of reviews)
    for (const q of r.questions) for (const issue of q.issues) out.push({ id: `r:${r.id}:${q.index}`, issue, context: r.interviewId, source: 'interview', question: q.question, at: r.updatedAt })
  return out
}

export function detectPatterns(obs: Observation[]): Pattern[] {
  const out: Pattern[] = []
  for (const issue of ISSUE_KEYS) {
    const ev = obs.filter((o) => o.issue === issue)
    const answers = new Set(ev.map((o) => o.id)).size
    const contexts = new Set(ev.map((o) => o.context)).size
    if (answers >= PATTERN_MIN_ANSWERS && contexts >= PATTERN_MIN_CONTEXTS)
      out.push({ issue, evidence: ev, contexts, interviews: new Set(ev.filter((o) => o.source === 'interview').map((o) => o.context)).size, answers })
  }
  return out.sort((a, b) => b.answers - a.answers)
}

/** Validate patterns proposed by Claude against the same evidence threshold. */
export function validatePattern(evidenceIds: string[], obs: Observation[], issue: IssueKey): Pattern | null {
  const ev = obs.filter((o) => evidenceIds.includes(o.id) && o.issue === issue)
  const answers = new Set(ev.map((o) => o.id)).size
  const contexts = new Set(ev.map((o) => o.context)).size
  if (answers < PATTERN_MIN_ANSWERS || contexts < PATTERN_MIN_CONTEXTS) return null
  return { issue, evidence: ev, contexts, interviews: new Set(ev.filter((o) => o.source === 'interview').map((o) => o.context)).size, answers }
}

export interface InterviewLearning {
  id: string
  kind: 'pattern'
  issue: IssueKey
  title: string
  /** The Playbook rule proposed (and, if accepted, added). */
  rule: string
  evidenceIds: string[]
  status: 'accepted' | 'dismissed'
  createdAt: number
  updatedAt: number
}

export function parseLearnings(raw: unknown): InterviewLearning[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) =>
    r && typeof r.id === 'string' && (ISSUE_KEYS as readonly unknown[]).includes(r.issue)
      ? [
          {
            id: r.id,
            kind: 'pattern' as const,
            issue: r.issue as IssueKey,
            title: typeof r.title === 'string' ? r.title : '',
            rule: typeof r.rule === 'string' ? r.rule : '',
            evidenceIds: Array.isArray(r.evidenceIds) ? r.evidenceIds.filter((x: unknown): x is string => typeof x === 'string') : [],
            status: r.status === 'accepted' ? 'accepted' : 'dismissed',
            createdAt: Number(r.createdAt) || Date.now(),
            updatedAt: Number(r.updatedAt) || Date.now(),
          } satisfies InterviewLearning,
        ]
      : [],
  )
}

/** A pattern is proposed again only after clearly more evidence than when it was last dismissed. */
export function shouldPropose(p: Pattern, learnings: InterviewLearning[]): boolean {
  const prior = learnings.find((l) => l.issue === p.issue)
  if (!prior) return true
  if (prior.status === 'accepted') return false
  return p.answers >= prior.evidenceIds.length + PATTERN_MIN_ANSWERS
}

export const PLAYBOOK_RULE: Record<IssueKey, { en: string; zh: string }> = {
  late_direct_answer: { en: 'Lead with the direct answer before giving background.', zh: '先直接回答问题，再补充背景。' },
  long_background: { en: 'Keep background to one or two sentences.', zh: '背景介绍控制在一两句话以内。' },
  unclear_ownership: { en: 'Say clearly what I personally owned, not only what the team did.', zh: '讲清楚我个人负责了什么，而不只是团队做了什么。' },
  missing_evidence: { en: 'Include a metric or concrete example when I have one.', zh: '有数据或具体例子时一定带上。' },
  missing_result: { en: 'End each story with the result.', zh: '每个故事都以结果收尾。' },
  long_answer: { en: 'Keep answers to the depth the question needs; offer to go deeper.', zh: '回答深度匹配问题需要，可以主动提出展开讲。' },
  short_answer: { en: 'Give at least one concrete example, not just a one-line answer.', zh: '至少给一个具体例子，不要只答一句。' },
  repetition: { en: 'Mention each point once, then move to action and result.', zh: '每个要点只讲一次，然后进入行动和结果。' },
  fillers: { en: 'Pause instead of filling silence.', zh: '用停顿代替口头禅。' },
  weak_role_link: { en: 'Connect each answer back to the role.', zh: '每个回答都要回扣到这个岗位。' },
}
