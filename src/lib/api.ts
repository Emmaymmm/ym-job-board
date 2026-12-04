import type { z } from 'zod'
import { CodedError, isErrorCode } from './errors'
import {
  GoalBreakdownSchema,
  GoalParseSchema,
  type GoalBreakdownRequest,
  type GoalParseRequest,
  DraftUnitSchema,
  ExtractFactsSchema,
  FactDetectionSchema,
  JdAnalysisSchema,
  MaterialSchema,
  OptimizeSchema,
  ParsedResumeSchema,
  TailorSchema,
  type DraftUnitRequest,
  type FactDetectRequest,
  type JdRequest,
  type MaterialRequest,
  type OptimizeRequest,
  type ParseResumeRequest,
  type TailorRequest,
  AgentPlanSchema,
  FitAnalysisSchema,
  OpportunityAnalysisSchema,
  RecruiterMessageSchema,
  SearchResultSchema,
  type AnalyzeRequest,
  type OpportunityAnalyzeRequest,
  type PlanRequest,
  type RecruiterMessageRequest,
  type SearchRequest,
} from './schemas'

import {
  DeepDiveSchema,
  ExtractQuestionsSchema,
  GamePlanSchema,
  ImprovedAnswerSchema,
  InterviewerQuestionsSchema,
  InterviewReviewSchema,
  LikelyQuestionsSchema,
  OptimizeAnswerSchema,
  PatternSchema,
  PracticeReviewSchema,
  StorySuggestSchema,
  StoryVersionSchema,
  type DeepDiveRequest,
  type ExtractQuestionsRequest,
  type GamePlanRequest,
  type ImprovedAnswerRequest,
  type InterviewerQuestionsRequest,
  type InterviewReviewRequest,
  type LikelyQuestionsRequest,
  type OptimizeAnswerRequest,
  type PatternRequest,
  type PracticeReviewRequest,
  type StorySuggestRequest,
  type StoryVersionRequest,
} from './schemas'

/** The Anthropic key saved in Settings on this browser (shared by the real site and its test builds). */
export const AI_KEY_STORAGE = 'ym-job-board:anthropic-key'
export function browserAiKey(): string {
  try {
    return localStorage.getItem(AI_KEY_STORAGE)?.trim() ?? ''
  } catch {
    return ''
  }
}
/** Keys for searching with your own accounts: DeepSeek (thinking) + Tavily (web search). */
export const DEEPSEEK_KEY_STORAGE = 'ym-job-board:deepseek-key'
export const TAVILY_KEY_STORAGE = 'ym-job-board:tavily-key'
export function searchKeys(): { deepseek: string; tavily: string } {
  try {
    return { deepseek: localStorage.getItem(DEEPSEEK_KEY_STORAGE)?.trim() ?? '', tavily: localStorage.getItem(TAVILY_KEY_STORAGE)?.trim() ?? '' }
  } catch {
    return { deepseek: '', tavily: '' }
  }
}
/** Both keys saved: job search runs with DeepSeek + Tavily, whatever the other AI settings. */
export const hasOwnSearch = () => {
  const k = searchKeys()
  return !!(k.deepseek && k.tavily)
}

/** Built for a host with no AI server (GitHub Pages): AI runs in the browser with the saved key. */
const STATIC_HOST = import.meta.env.VITE_STATIC === '1'

/** Member mode on/off for this browser (shared with test builds). Default: on for the hosted site. */
export const MANUAL_AI_STORAGE = 'ym-job-board:ai-manual'
export function manualAiSetting(): boolean {
  try {
    const v = localStorage.getItem(MANUAL_AI_STORAGE)
    return v === null ? STATIC_HOST : v === '1'
  } catch {
    return STATIC_HOST
  }
}
/** AI tasks go to the user's own ChatGPT / Claude by copy and paste (no API key saved). */
export const isManualAi = () => !browserAiKey() && manualAiSetting()

/**
 * In member mode these run with the local rules instead of asking the user:
 * the fact check fires on its own after résumé edits, the search plan would
 * mean a second copy-paste before every search, and an imported résumé should open at once.
 */
const MANUAL_LOCAL: Record<string, (body: unknown) => Promise<unknown>> = {
  '/api/ai/fact': async (b) => (await import('./demoStudio')).demoDetectFact(b as FactDetectRequest),
  '/api/ai/plan': async (b) => (await import('./demoAgent')).interpretDemo(b as PlanRequest),
  // Importing a résumé should open it straight away; the local split keeps the wording as written.
  '/api/ai/parse-resume': async (b) => (await import('./demoStudio')).demoParseResume(b as ParseResumeRequest),
}

async function post<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
  if (isManualAi()) {
    const local = MANUAL_LOCAL[path]
    if (local) return schema.parse(await local(body))
    const [{ manualPrompt }, { requestManual }] = await Promise.all([import('../ai/manual'), import('../ai/manualStore')])
    const { prompt, web } = manualPrompt(path, body)
    return (await requestManual({ path, prompt, web, accept: (text) => parseAgentJson(text, schema) })) as T
  }
  const key = browserAiKey()
  if (key || STATIC_HOST) {
    if (!key) throw new CodedError('no_key')
    const { runInBrowser } = await import('../ai/browser')
    const parsed = schema.safeParse(await runInBrowser(path, body, key))
    if (!parsed.success) throw new CodedError('bad_result')
    return parsed.data
  }
  let res: Response
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new CodedError('unreachable')
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const body = (data && typeof data === 'object' ? data : {}) as { error?: unknown; code?: unknown }
    if (isErrorCode(body.code)) throw new CodedError(body.code, String(body.error ?? ''))
    if (res.status === 404) throw new CodedError('not_found')
    throw new Error(typeof body.error === 'string' ? body.error : `Request failed (${res.status})`)
  }
  // Never accept a malformed result silently.
  const parsed = schema.safeParse(data)
  if (!parsed.success) throw new CodedError('bad_result')
  return parsed.data
}

export async function searchOpportunities(req: SearchRequest) {
  if (hasOwnSearch()) {
    const { runOwnSearch } = await import('../ai/ownSearch')
    return runOwnSearch(req, searchKeys())
  }
  return post('/api/ai/search', req, SearchResultSchema)
}
export const analyzeFit = (req: AnalyzeRequest) => post('/api/ai/analyze', req, FitAnalysisSchema)
export const interpretCommand = (req: PlanRequest) => post('/api/ai/plan', req, AgentPlanSchema)
export const analyzeOpportunityRequest = (req: OpportunityAnalyzeRequest) => post('/api/ai/opportunity', req, OpportunityAnalysisSchema)

/** Whether the local AI server has an API key; null if the server isn't reachable. */
export async function aiStatus(): Promise<boolean | null> {
  if (browserAiKey() || isManualAi()) return true
  if (STATIC_HOST) return false
  try {
    const res = await fetch('/api/ai/status')
    if (!res.ok) return null
    const data = (await res.json()) as { configured?: unknown }
    return data.configured === true
  } catch {
    return null
  }
}

// Sprint 3 — Application Studio
export const studioApi = {
  analyzeJd: (req: JdRequest) => post('/api/ai/jd', req, JdAnalysisSchema),
  tailor: (req: TailorRequest) => post('/api/ai/tailor', req, TailorSchema),
  optimize: (req: OptimizeRequest) => post('/api/ai/optimize', req, OptimizeSchema),
  material: (req: MaterialRequest) => post('/api/ai/material', req, MaterialSchema),
  detectFact: (req: FactDetectRequest) => post('/api/ai/fact', req, FactDetectionSchema),
  extractFacts: (req: { profile: string }) => post('/api/ai/extract-facts', req, ExtractFactsSchema),
  draftUnit: (req: DraftUnitRequest) => post('/api/ai/draft-unit', req, DraftUnitSchema),
  parseResume: (req: ParseResumeRequest) => post('/api/ai/parse-resume', req, ParsedResumeSchema),
  parseGoal: (req: GoalParseRequest) => post('/api/ai/goal', req, GoalParseSchema),
  breakdownGoal: (req: GoalBreakdownRequest) => post('/api/ai/goal-breakdown', req, GoalBreakdownSchema),
}

// Sprint 5 — Interview Intelligence. Responses are schema-validated; malformed results throw.
export const interviewApi = {
  gamePlan: (req: GamePlanRequest) => post('/api/ai/interview/game-plan', req, GamePlanSchema),
  suggestStories: (req: StorySuggestRequest) => post('/api/ai/interview/stories', req, StorySuggestSchema),
  likelyQuestions: (req: LikelyQuestionsRequest) => post('/api/ai/interview/questions', req, LikelyQuestionsSchema),
  interviewerQuestions: (req: InterviewerQuestionsRequest) => post('/api/ai/interview/ask', req, InterviewerQuestionsSchema),
  deepDive: (req: DeepDiveRequest) => post('/api/ai/interview/deep-dive', req, DeepDiveSchema),
  storyVersion: (req: StoryVersionRequest) => post('/api/ai/interview/story-version', req, StoryVersionSchema),
  optimizeAnswer: (req: OptimizeAnswerRequest) => post('/api/ai/interview/optimize', req, OptimizeAnswerSchema),
  reviewPractice: (req: PracticeReviewRequest) => post('/api/ai/interview/practice-review', req, PracticeReviewSchema),
  extractQuestions: (req: ExtractQuestionsRequest) => post('/api/ai/interview/extract-questions', req, ExtractQuestionsSchema),
  reviewInterview: (req: InterviewReviewRequest) => post('/api/ai/interview/review', req, InterviewReviewSchema),
  improveAnswer: (req: ImprovedAnswerRequest) => post('/api/ai/interview/improve', req, ImprovedAnswerSchema),
  detectPatterns: (req: PatternRequest) => post('/api/ai/interview/patterns', req, PatternSchema),
}

export const draftRecruiterMessage = (req: RecruiterMessageRequest) => post('/api/ai/message', req, RecruiterMessageSchema)

/** Extract and validate a JSON object from an agent's reply (tolerates code fences and prose). */
export function parseAgentJson<T>(text: string, schema: z.ZodType<T>): T {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new CodedError('no_json')
  let raw: unknown
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new CodedError('bad_json')
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw new CodedError('bad_shape')
  return parsed.data
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
