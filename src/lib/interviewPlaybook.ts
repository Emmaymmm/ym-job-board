// Interview Playbook and Core Answers (Career Brain). General principles are
// fixed reference dimensions; user rules and core answers are edited only by
// the user (or by accepting a proposal).
import type { CareerFact } from './careerFacts'
import { readKey } from './storage'

/** General principles — dimensions, not a score. */
export const PRINCIPLES = ['relevance', 'clarity', 'structure', 'evidence', 'conciseness', 'ownership', 'result', 'directness', 'communication', 'depth'] as const
export type Principle = (typeof PRINCIPLES)[number]

const DEFAULT_RULES = {
  en: [
    'Answer directly first',
    'Minimize unnecessary background',
    'Use specific examples',
    'Include metrics when available',
    'Clearly distinguish my personal contribution',
    'Explain decisions, not only actions',
    'Connect the answer to the role',
    'Guide the discussion toward my strongest relevant experience',
    'Avoid robotic, memorized wording',
  ],
  zh: ['先直接回答', '尽量减少不必要的背景', '用具体例子', '有数据时带上数据', '明确区分我个人的贡献', '解释决策，而不只是动作', '把回答和岗位联系起来', '把话题引向我最相关、最强的经历', '避免背诵感、机械的措辞'],
}

export interface InterviewPlaybook {
  rules: string[]
}

export function parseInterviewPlaybook(raw: unknown): InterviewPlaybook {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (r && Array.isArray(r.rules)) return { rules: r.rules.filter((x): x is string => typeof x === 'string' && !!x.trim()) }
  // First use: seed in the interface language; the user edits freely.
  return { rules: DEFAULT_RULES[readKey('ym-job-board:lang') === 'zh' ? 'zh' : 'en'] }
}

export const CORE_KEYS = ['about_me', 'why_ai', 'why_direction', 'why_role', 'transition', 'strengths', 'weaknesses'] as const
export type CoreKey = (typeof CORE_KEYS)[number]
export type CoreLang = 'en' | 'zh'

export interface CoreVersion {
  text: string
  state: 'draft' | 'confirmed' | 'locked'
  writtenAt: number
  suggestion: { text: string; reasons: Array<{ dimension: string; note: string }>; engine: 'ai' | 'demo'; createdAt: number } | null
}

export type CoreAnswers = Partial<Record<CoreKey, Partial<Record<CoreLang, CoreVersion>>>>

/** The Question Bank family each core answer serves. */
export const CORE_FAMILY: Partial<Record<CoreKey, string>> = { about_me: 'about_me', why_ai: 'why_ai', why_role: 'why_role', transition: 'transition', strengths: 'strengths', weaknesses: 'weaknesses' }

export function parseCoreAnswers(raw: unknown): CoreAnswers {
  if (!raw || typeof raw !== 'object') return {}
  const out: CoreAnswers = {}
  for (const k of CORE_KEYS) {
    const v = (raw as Record<string, unknown>)[k] as Record<string, unknown> | undefined
    if (!v || typeof v !== 'object') continue
    const entry: Partial<Record<CoreLang, CoreVersion>> = {}
    for (const l of ['en', 'zh'] as const) {
      const x = v[l] as Record<string, unknown> | undefined
      if (!x || typeof x.text !== 'string') continue
      const s = x.suggestion as Record<string, unknown> | null
      entry[l] = {
        text: x.text,
        state: x.state === 'confirmed' || x.state === 'locked' ? x.state : 'draft',
        writtenAt: Number(x.writtenAt) || Date.now(),
        suggestion: s && typeof s.text === 'string' ? { text: s.text, reasons: Array.isArray(s.reasons) ? (s.reasons as Array<{ dimension: string; note: string }>).filter((r) => r && typeof r.note === 'string') : [], engine: s.engine === 'ai' ? 'ai' : 'demo', createdAt: Number(s.createdAt) || Date.now() } : null,
      }
    }
    out[k] = entry
  }
  return out
}

/** Facts confirmed one by one after this wording was written → "Update Available" (never a rewrite). */
export const coreUpdateAvailable = (v: CoreVersion | undefined, facts: CareerFact[]) => !!v?.text.trim() && facts.some((f) => f.origin !== 'profile_extract' && f.createdAt > v.writtenAt)
