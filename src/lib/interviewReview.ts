// Interview Review: built from the corrected transcript. Measured signals are
// stored with each answer; narrative feedback comes from Claude or demo rules.
import { CHECK_DIMENSIONS, ISSUE_KEYS, type CheckDimension, type IssueKey } from './schemas'
import type { DurationLabel } from './answerSignals'
import type { PracticeCheck } from './practice'

export interface ImprovedDraft {
  text: string
  state: 'draft' | 'confirmed' | 'locked'
  notes: string[]
  placeholders: string[]
  engine: 'ai' | 'demo' | 'manual'
}

export interface QuestionReview {
  index: number
  question: string
  /** Question Bank entry, once added. */
  questionId: string
  answer: string
  durationSeconds: number | null
  durationLabel: DurationLabel | ''
  directSeconds: number | null
  directRatio: number | null
  fillers: Array<{ word: string; count: number }>
  fillerFlag: boolean
  repeated: Array<{ phrase: string; count: number }>
  interjections: number
  whatWorked: string[]
  couldImprove: string[]
  checks: PracticeCheck[]
  suggestedStructure: string
  relevantStoryId: string
  ownershipQuestion: string
  issues: IssueKey[]
  improvedDraft: ImprovedDraft | null
}

export interface InterviewReview {
  id: string
  interviewId: string
  transcriptId: string
  engine: 'ai' | 'demo' | 'manual'
  summary: string
  strongMoments: string[]
  areasToImprove: string[]
  topics: Array<{ topic: string; observation: string }>
  missedOpportunities: string[]
  nextPractice: string[]
  questions: QuestionReview[]
  /** The user's own notes — available with or without AI. */
  userNotes: string
  /** Transcript version the review was generated from; newer corrections → "Review again". */
  transcriptUpdatedAt: number
  createdAt: number
  updatedAt: number
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const counts = (v: unknown, k: 'word' | 'phrase') => (Array.isArray(v) ? v.flatMap((x) => (x && typeof x[k] === 'string' ? [{ [k]: x[k], count: Number(x.count) || 0 }] : [])) : [])

export const emptyReview = (interviewId: string, transcriptId: string): InterviewReview => ({
  id: crypto.randomUUID(),
  interviewId,
  transcriptId,
  engine: 'manual',
  summary: '',
  strongMoments: [],
  areasToImprove: [],
  topics: [],
  missedOpportunities: [],
  nextPractice: [],
  questions: [],
  userNotes: '',
  transcriptUpdatedAt: 0,
  createdAt: Date.now(),
  updatedAt: Date.now(),
})

export function parseReviews(raw: unknown): InterviewReview[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string') return []
    return [
      {
        id: r.id,
        interviewId: str(r.interviewId),
        transcriptId: str(r.transcriptId),
        engine: r.engine === 'ai' || r.engine === 'demo' ? r.engine : 'manual',
        summary: str(r.summary),
        strongMoments: strs(r.strongMoments),
        areasToImprove: strs(r.areasToImprove),
        topics: Array.isArray(r.topics) ? r.topics.flatMap((x: Record<string, unknown>) => (x && typeof x.topic === 'string' ? [{ topic: x.topic, observation: str(x.observation) }] : [])) : [],
        missedOpportunities: strs(r.missedOpportunities),
        nextPractice: strs(r.nextPractice),
        questions: Array.isArray(r.questions)
          ? r.questions.flatMap((q: Record<string, unknown>) => {
              if (!q || typeof q.question !== 'string') return []
              const d = q.improvedDraft as Record<string, unknown> | null
              return [
                {
                  index: Number(q.index) || 0,
                  question: q.question,
                  questionId: str(q.questionId),
                  answer: str(q.answer),
                  durationSeconds: numOrNull(q.durationSeconds),
                  durationLabel: (['very_short', 'possibly_short', 'appropriate', 'possibly_long', 'very_long'].includes(q.durationLabel as string) ? q.durationLabel : '') as DurationLabel | '',
                  directSeconds: numOrNull(q.directSeconds),
                  directRatio: numOrNull(q.directRatio),
                  fillers: counts(q.fillers, 'word') as QuestionReview['fillers'],
                  fillerFlag: q.fillerFlag === true,
                  repeated: counts(q.repeated, 'phrase') as QuestionReview['repeated'],
                  interjections: Number(q.interjections) || 0,
                  whatWorked: strs(q.whatWorked),
                  couldImprove: strs(q.couldImprove),
                  checks: Array.isArray(q.checks)
                    ? q.checks.flatMap((c: Record<string, unknown>) => (c && (CHECK_DIMENSIONS as readonly unknown[]).includes(c.dimension) ? [{ dimension: c.dimension as CheckDimension, status: c.status === 'clear' || c.status === 'unclear' ? c.status : 'improve', note: str(c.note) } as PracticeCheck] : []))
                    : [],
                  suggestedStructure: str(q.suggestedStructure),
                  relevantStoryId: str(q.relevantStoryId),
                  ownershipQuestion: str(q.ownershipQuestion),
                  issues: Array.isArray(q.issues) ? q.issues.filter((x): x is IssueKey => (ISSUE_KEYS as readonly unknown[]).includes(x)) : [],
                  improvedDraft:
                    d && typeof d.text === 'string'
                      ? { text: d.text, state: d.state === 'confirmed' || d.state === 'locked' ? d.state : 'draft', notes: strs(d.notes), placeholders: strs(d.placeholders), engine: d.engine === 'ai' || d.engine === 'demo' ? d.engine : 'manual' }
                      : null,
                } satisfies QuestionReview,
              ]
            })
          : [],
        userNotes: str(r.userNotes),
        transcriptUpdatedAt: Number(r.transcriptUpdatedAt) || 0,
        createdAt: Number(r.createdAt) || Date.now(),
        updatedAt: Number(r.updatedAt) || Date.now(),
      } satisfies InterviewReview,
    ]
  })
}
