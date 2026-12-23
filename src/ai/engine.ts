// The AI tasks behind every /api/ai/* endpoint. Shared by the local dev server
// (server/ai.ts, key from .env.local) and the browser (src/ai/browser.ts, key the
// user saved in Settings, used on the hosted site, which has no server).
import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import {
  ANALYZE_SYSTEM,
  analyzePrompt,
  MESSAGE_SYSTEM,
  messagePrompt,
  OPPORTUNITY_SYSTEM,
  opportunityPrompt,
  PLAN_SYSTEM,
  planPrompt,
  SEARCH_SYSTEM,
  searchPrompt,
} from '../lib/prompts'
import {
  DRAFT_SYSTEM,
  draftPrompt,
  EXTRACT_SYSTEM,
  FACT_SYSTEM,
  factPrompt,
  JD_SYSTEM,
  jdPrompt,
  MATERIAL_SYSTEM,
  materialPrompt,
  OPTIMIZE_SYSTEM,
  optimizePrompt,
  PARSE_SYSTEM,
  parsePrompt,
  TAILOR_SYSTEM,
  tailorPrompt,
  GOAL_SYSTEM,
  goalPrompt,
  APPLICATION_SYSTEM,
  applicationPrompt,
  BREAKDOWN_SYSTEM,
  breakdownPrompt,
} from '../lib/studioPrompts'
import * as IP from '../lib/interviewPrompts'
import type { ErrorCode } from '../lib/errors'
import {
  AgentPlanSchema,
  DraftUnitSchema,
  ExtractFactsSchema,
  FactDetectionSchema,
  FitAnalysisSchema,
  GoalBreakdownSchema,
  GoalParseSchema,
  JdAnalysisSchema,
  MaterialSchema,
  OptimizeSchema,
  ParsedResumeSchema,
  TailorSchema,
  OpportunityAnalysisSchema,
  RecruiterMessageSchema,
  SearchResultSchema,
  type AnalyzeRequest,
  type DraftUnitRequest,
  type FactDetectRequest,
  type GoalBreakdownRequest,
  type GoalParseRequest,
  type JdRequest,
  type MaterialRequest,
  type OptimizeRequest,
  type ParseResumeRequest,
  type TailorRequest,
  type OpportunityAnalyzeRequest,
  type PlanRequest,
  type RecruiterMessageRequest,
  type SearchRequest,
  ApplicationAnswersSchema,
  type ApplicationAnswersRequest,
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
} from '../lib/schemas'

const MODEL = 'claude-opus-5-5'
const MAX_TURNS = 8

function jsonSchema(schema: z.ZodType) {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>
  return rest as Anthropic.Beta.BetaTool.InputSchema
}

/**
 * Run Claude with the given server tools plus a strict "submit" tool, and
 * return the validated input of the submit call.
 */
async function runWithSubmit<T>(client: Anthropic, opts: {
  system: string
  prompt: string
  serverTools: Anthropic.Beta.BetaToolUnion[]
  submitName: string
  submitDescription: string
  schema: z.ZodType<T>
  effort: 'low' | 'medium' | 'high'
}): Promise<T> {
  const submitTool: Anthropic.Beta.BetaTool = {
    name: opts.submitName,
    description: opts.submitDescription,
    strict: true,
    input_schema: jsonSchema(opts.schema),
  }
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: 'user', content: `${opts.prompt}\n\nWhen you are done, call ${opts.submitName} exactly once with your results.` },
  ]

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: opts.effort },
      system: opts.system,
      tools: [...opts.serverTools, submitTool],
      messages,
    })

    if (response.stop_reason === 'refusal') {
      throw new HttpError(422, 'Claude declined this request. Try rephrasing your criteria or job description.', 'refusal')
    }

    const submit = response.content.find(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use' && b.name === opts.submitName,
    )
    if (submit) {
      const parsed = opts.schema.safeParse(submit.input)
      if (parsed.success) return parsed.data
      messages.push({ role: 'assistant', content: response.content })
      messages.push({
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: submit.id, is_error: true, content: `Invalid input: ${parsed.error.message}. Call ${opts.submitName} again.` }],
      })
      continue
    }

    messages.push({ role: 'assistant', content: response.content })
    // pause_turn: a long server-tool turn paused; resend to let it continue.
    if (response.stop_reason !== 'pause_turn') {
      messages.push({ role: 'user', content: `Call ${opts.submitName} now with your results.` })
    }
  }
  throw new HttpError(504, 'Claude did not finish in time. Please try again.', 'timeout')
}

export class HttpError extends Error {
  status: number
  /** Lets the browser show a translated message. */
  code?: ErrorCode
  constructor(status: number, message: string, code?: ErrorCode) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function toHttpError(err: unknown): HttpError {
  if (err instanceof HttpError) return err
  if (err instanceof Anthropic.AuthenticationError) {
    return new HttpError(401, 'No valid Anthropic API key. Add ANTHROPIC_API_KEY to .env.local and restart `npm run dev`.', 'no_key')
  }
  if (err instanceof Anthropic.RateLimitError) return new HttpError(429, 'Rate limited by the Anthropic API — wait a moment and retry.', 'rate_limit')
  if (err instanceof Anthropic.APIError) return new HttpError(err.status ?? 502, `Anthropic API error: ${err.message}`)
  if (err instanceof Error && /api key|apiKey|authentication/i.test(err.message)) {
    return new HttpError(401, 'No Anthropic API key found. Add ANTHROPIC_API_KEY to .env.local and restart `npm run dev`.', 'no_key')
  }
  return new HttpError(500, err instanceof Error ? err.message : 'Unexpected error')
}

/** A Studio task: one system prompt, one schema, no server tools. */
type Effort = 'low' | 'medium' | 'high'

/** One AI task: how to prompt it and what it must return. Used by the API (createRoutes) and by member mode (manualPrompt). */
export interface TaskSpec {
  system: string
  prompt: (body: unknown) => string
  schema: z.ZodType
  submitDescription: string
  effort: Effort
  submitName?: string
  /** Live web access the task uses: search for new postings, or read the posting at a link. */
  web?: (body: unknown) => 'search' | 'fetch' | null
}

const spec = <Req,>(system: string, prompt: (r: Req) => string, schema: z.ZodType, submitDescription: string, effort: Effort = 'medium', extra: Partial<TaskSpec> = {}): TaskSpec => ({
  system,
  prompt: (body) => prompt(body as Req),
  schema,
  submitDescription,
  effort,
  ...extra,
})

const fetchIf = (url: string, jd: string) => (!jd.trim() && /^https?:\/\//.test(url) ? 'fetch' : null)

/** Every AI endpoint by path. */
export const TASKS: Record<string, TaskSpec> = {
  // Sprint 6A — Application Assistant (open-ended form questions, batched)
  '/api/ai/application-answers': spec<ApplicationAnswersRequest>(APPLICATION_SYSTEM, applicationPrompt, ApplicationAnswersSchema, 'Submit the draft answers.'),
  // Sprint 5 — Interview Intelligence: one focused task per endpoint.
  '/api/ai/interview/game-plan': spec<GamePlanRequest>(IP.GAMEPLAN_SYSTEM, IP.gamePlanPrompt, GamePlanSchema, 'Submit the interview game plan.', 'high'),
  '/api/ai/interview/stories': spec<StorySuggestRequest>(IP.STORIES_SYSTEM, IP.storiesPrompt, StorySuggestSchema, 'Submit the story recommendations.'),
  '/api/ai/interview/questions': spec<LikelyQuestionsRequest>(IP.QUESTIONS_SYSTEM, IP.questionsPrompt, LikelyQuestionsSchema, 'Submit the likely questions.'),
  '/api/ai/interview/ask': spec<InterviewerQuestionsRequest>(IP.ASK_SYSTEM, IP.askPrompt, InterviewerQuestionsSchema, 'Submit the questions to ask.', 'low'),
  '/api/ai/interview/deep-dive': spec<DeepDiveRequest>(IP.DEEPDIVE_SYSTEM, IP.deepDivePrompt, DeepDiveSchema, 'Submit the follow-up questions and possible facts.'),
  '/api/ai/interview/story-version': spec<StoryVersionRequest>(IP.STORYVERSION_SYSTEM, IP.storyVersionPrompt, StoryVersionSchema, 'Submit the answer version.'),
  '/api/ai/interview/optimize': spec<OptimizeAnswerRequest>(IP.OPTIMIZE_ANSWER_SYSTEM, IP.optimizeAnswerPrompt, OptimizeAnswerSchema, 'Submit the optimized answer.'),
  '/api/ai/interview/practice-review': spec<PracticeReviewRequest>(IP.PRACTICE_SYSTEM, IP.practicePrompt, PracticeReviewSchema, 'Submit the practice review.'),
  '/api/ai/interview/extract-questions': spec<ExtractQuestionsRequest>(IP.EXTRACT_Q_SYSTEM, IP.extractQPrompt, ExtractQuestionsSchema, 'Submit the extracted questions.'),
  '/api/ai/interview/review': spec<InterviewReviewRequest>(IP.REVIEW_SYSTEM, IP.reviewPrompt, InterviewReviewSchema, 'Submit the interview review.', 'high'),
  '/api/ai/interview/improve': spec<ImprovedAnswerRequest>(IP.IMPROVE_SYSTEM, IP.improvePrompt, ImprovedAnswerSchema, 'Submit the improved draft.'),
  '/api/ai/interview/patterns': spec<PatternRequest>(IP.PATTERN_SYSTEM, IP.patternPrompt, PatternSchema, 'Submit the recurring patterns.'),
  // Sprint 4 — Goals
  '/api/ai/goal': spec<GoalParseRequest>(GOAL_SYSTEM, goalPrompt, GoalParseSchema, 'Submit the structured goal.', 'low'),
  '/api/ai/goal-breakdown': spec<GoalBreakdownRequest>(BREAKDOWN_SYSTEM, breakdownPrompt, GoalBreakdownSchema, 'Submit the checkpoints.', 'low'),
  // Sprint 3 — Application Studio
  '/api/ai/jd': spec<JdRequest>(JD_SYSTEM, jdPrompt, JdAnalysisSchema, 'Submit the JD analysis.'),
  '/api/ai/tailor': spec<TailorRequest>(TAILOR_SYSTEM, tailorPrompt, TailorSchema, 'Submit the tailoring proposal.', 'high'),
  '/api/ai/optimize': spec<OptimizeRequest>(OPTIMIZE_SYSTEM, optimizePrompt, OptimizeSchema, 'Submit the optimized section.'),
  '/api/ai/material': spec<MaterialRequest>(MATERIAL_SYSTEM, materialPrompt, MaterialSchema, 'Submit the drafted material.'),
  '/api/ai/fact': spec<FactDetectRequest>(FACT_SYSTEM, factPrompt, FactDetectionSchema, 'Submit the fact check.', 'low'),
  '/api/ai/extract-facts': spec<{ profile: string }>(EXTRACT_SYSTEM, (r) => `<profile>\n${r.profile}\n</profile>`, ExtractFactsSchema, 'Submit the extracted facts.'),
  '/api/ai/draft-unit': spec<DraftUnitRequest>(DRAFT_SYSTEM, draftPrompt, DraftUnitSchema, 'Submit the drafted bullet.', 'low'),
  '/api/ai/parse-resume': spec<ParseResumeRequest>(PARSE_SYSTEM, parsePrompt, ParsedResumeSchema, 'Submit the parsed résumé.'),
  // Sprint 1–2 — Discover
  '/api/ai/plan': spec<PlanRequest>(PLAN_SYSTEM, planPrompt, AgentPlanSchema, 'Submit the structured search plan.', 'low', { submitName: 'submit_plan' }),
  '/api/ai/opportunity': spec<OpportunityAnalyzeRequest>(OPPORTUNITY_SYSTEM, opportunityPrompt, OpportunityAnalysisSchema, 'Submit the opportunity analysis.', 'medium', {
    submitName: 'submit_analysis',
    web: (b) => fetchIf((b as OpportunityAnalyzeRequest).opportunity.sourceUrl, (b as OpportunityAnalyzeRequest).opportunity.jd),
  }),
  '/api/ai/message': spec<RecruiterMessageRequest>(MESSAGE_SYSTEM, messagePrompt, RecruiterMessageSchema, 'Submit the drafted recruiter message.', 'low', { submitName: 'submit_message' }),
  '/api/ai/search': spec<SearchRequest>(SEARCH_SYSTEM, (r) => searchPrompt({ ...r, limit: Math.min(Math.max(r.limit || 8, 1), 20) }), SearchResultSchema, 'Submit the open roles you found for the candidate.', 'medium', {
    submitName: 'submit_opportunities',
    web: () => 'search',
  }),
  '/api/ai/analyze': spec<AnalyzeRequest>(ANALYZE_SYSTEM, analyzePrompt, FitAnalysisSchema, 'Submit the fit analysis for this job.', 'medium', {
    submitName: 'submit_analysis',
    web: (b) => fetchIf((b as AnalyzeRequest).job.link, (b as AnalyzeRequest).job.jd),
  }),
}

const SERVER_TOOLS: Record<'search' | 'fetch', Anthropic.Beta.BetaToolUnion> = {
  search: { type: 'web_search_20260209', name: 'web_search', max_uses: 12 },
  fetch: { type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 2 },
}

/** Every AI endpoint by path, run through the API. `client` makes the Anthropic client for one request. */
export function createRoutes(client: () => Anthropic): Record<string, (body: unknown) => Promise<unknown>> {
  return Object.fromEntries(
    Object.entries(TASKS).map(([path, t]) => [
      path,
      async (body: unknown) => {
        let prompt: string
        try {
          prompt = t.prompt(body)
        } catch {
          throw new HttpError(400, 'Invalid request body')
        }
        const web = t.web?.(body)
        return runWithSubmit(client(), {
          system: t.system,
          prompt,
          serverTools: web ? [SERVER_TOOLS[web]] : [],
          submitName: t.submitName ?? 'submit_result',
          submitDescription: t.submitDescription,
          schema: t.schema,
          effort: t.effort,
        })
      },
    ]),
  )
}
