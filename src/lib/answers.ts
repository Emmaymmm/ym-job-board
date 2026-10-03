// Application Answer Library (Career Brain): reusable answers to common
// application questions, per market where the answer differs.
import type { Market } from './markets'

export type AnswerKey =
  | 'work_auth'
  | 'visa'
  | 'salary'
  | 'notice'
  | 'start_date'
  | 'relocation'
  | 'years_exp'
  | 'why_company'
  | 'why_role'
  | 'motivation'

/** Factual answers are reused as saved; open-ended ones are generated per job from these notes. */
export const ANSWER_QUESTIONS: ReadonlyArray<{ key: AnswerKey; kind: 'factual' | 'open'; label: { en: string; zh: string } }> = [
  { key: 'work_auth', kind: 'factual', label: { en: 'Work Authorization', zh: '工作许可' } },
  { key: 'visa', kind: 'factual', label: { en: 'Visa Sponsorship', zh: '签证需求' } },
  { key: 'salary', kind: 'factual', label: { en: 'Expected Salary', zh: '期望薪资' } },
  { key: 'notice', kind: 'factual', label: { en: 'Notice Period', zh: '离职通知期' } },
  { key: 'start_date', kind: 'factual', label: { en: 'Earliest Start Date', zh: '最早到岗时间' } },
  { key: 'relocation', kind: 'factual', label: { en: 'Relocation', zh: '是否接受异地' } },
  { key: 'years_exp', kind: 'factual', label: { en: 'Years of Experience', zh: '工作年限' } },
  { key: 'why_company', kind: 'open', label: { en: 'Why This Company', zh: '为什么选择这家公司' } },
  { key: 'why_role', kind: 'open', label: { en: 'Why This Role', zh: '为什么选择这个岗位' } },
  { key: 'motivation', kind: 'open', label: { en: 'Career Motivation', zh: '职业动机' } },
]

/** `any` applies to both markets; a market-specific answer wins over it. */
export type AnswerValues = Partial<Record<Market | 'any', string>>
export type AnswerLibrary = Partial<Record<AnswerKey, AnswerValues>>

export function parseAnswers(raw: unknown): AnswerLibrary {
  if (!raw || typeof raw !== 'object') return {}
  const out: AnswerLibrary = {}
  for (const q of ANSWER_QUESTIONS) {
    const v = (raw as Record<string, unknown>)[q.key]
    if (v && typeof v === 'object') {
      const r = v as Record<string, unknown>
      out[q.key] = Object.fromEntries((['any', 'cn', 'my'] as const).filter((k) => typeof r[k] === 'string' && r[k]).map((k) => [k, r[k]])) as AnswerValues
    }
  }
  return out
}

export const answerFor = (lib: AnswerLibrary, key: AnswerKey, market: Market) => lib[key]?.[market] || lib[key]?.any || ''
