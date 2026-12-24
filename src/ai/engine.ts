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
  maxTokens?: number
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
      max_tokens: opts.maxTokens ?? 16000,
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
function task<Req, T>(system: string, prompt: (r: Req) => string, schema: z.ZodType<T>, submitDescription: string, effort: 'low' | 'medium' | 'high' = 'medium') {
  return (client: () => Anthropic) => (body: unknown) => {
    let text: string
    try {
      text = prompt(body as Req)
    } catch {
      return Promise.reject(new HttpError(400, 'Invalid request body'))
    }
    return runWithSubmit(client(), { system, prompt: text, serverTools: [], submitName: 'submit_result', submitDescription, schema, effort })
  }
}

/** Every AI endpoint by path. `client` makes the Anthropic client for one request. */
export function createRoutes(client: () => Anthropic): Record<string, (body: unknown) => Promise<unknown>> {
  return {
  // Sprint 6A — Application Assistant (open-ended form questions, batched)
  '/api/ai/application-answers': task<ApplicationAnswersRequest, unknown>(APPLICATION_SYSTEM, applicationPrompt, ApplicationAnswersSchema, 'Submit the draft answers.')(client),
  // Sprint 5 — Interview Intelligence: one focused task per endpoint.
  '/api/ai/interview/game-plan': task<GamePlanRequest, unknown>(IP.GAMEPLAN_SYSTEM, IP.gamePlanPrompt, GamePlanSchema, 'Submit the interview game plan.', 'high')(client),
  '/api/ai/interview/stories': task<StorySuggestRequest, unknown>(IP.STORIES_SYSTEM, IP.storiesPrompt, StorySuggestSchema, 'Submit the story recommendations.')(client),
  '/api/ai/interview/questions': task<LikelyQuestionsRequest, unknown>(IP.QUESTIONS_SYSTEM, IP.questionsPrompt, LikelyQuestionsSchema, 'Submit the likely questions.')(client),
  '/api/ai/interview/ask': task<InterviewerQuestionsRequest, unknown>(IP.ASK_SYSTEM, IP.askPrompt, InterviewerQuestionsSchema, 'Submit the questions to ask.', 'low')(client),
  '/api/ai/interview/deep-dive': task<DeepDiveRequest, unknown>(IP.DEEPDIVE_SYSTEM, IP.deepDivePrompt, DeepDiveSchema, 'Submit the follow-up questions and possible facts.')(client),
  '/api/ai/interview/story-version': task<StoryVersionRequest, unknown>(IP.STORYVERSION_SYSTEM, IP.storyVersionPrompt, StoryVersionSchema, 'Submit the answer version.')(client),
  '/api/ai/interview/optimize': task<OptimizeAnswerRequest, unknown>(IP.OPTIMIZE_ANSWER_SYSTEM, IP.optimizeAnswerPrompt, OptimizeAnswerSchema, 'Submit the optimized answer.')(client),
  '/api/ai/interview/practice-review': task<PracticeReviewRequest, unknown>(IP.PRACTICE_SYSTEM, IP.practicePrompt, PracticeReviewSchema, 'Submit the practice review.')(client),
  '/api/ai/interview/extract-questions': task<ExtractQuestionsRequest, unknown>(IP.EXTRACT_Q_SYSTEM, IP.extractQPrompt, ExtractQuestionsSchema, 'Submit the extracted questions.')(client),
  '/api/ai/interview/review': task<InterviewReviewRequest, unknown>(IP.REVIEW_SYSTEM, IP.reviewPrompt, InterviewReviewSchema, 'Submit the interview review.', 'high')(client),
  '/api/ai/interview/improve': task<ImprovedAnswerRequest, unknown>(IP.IMPROVE_SYSTEM, IP.improvePrompt, ImprovedAnswerSchema, 'Submit the improved draft.')(client),
  '/api/ai/interview/patterns': task<PatternRequest, unknown>(IP.PATTERN_SYSTEM, IP.patternPrompt, PatternSchema, 'Submit the recurring patterns.')(client),
  // Sprint 4 — Goals
  '/api/ai/goal': task<GoalParseRequest, unknown>(GOAL_SYSTEM, goalPrompt, GoalParseSchema, 'Submit the structured goal.', 'low')(client),
  '/api/ai/goal-breakdown': task<GoalBreakdownRequest, unknown>(BREAKDOWN_SYSTEM, breakdownPrompt, GoalBreakdownSchema, 'Submit the checkpoints.', 'low')(client),
  // Sprint 3 — Application Studio
  '/api/ai/jd': task<JdRequest, unknown>(JD_SYSTEM, jdPrompt, JdAnalysisSchema, 'Submit the JD analysis.')(client),
  '/api/ai/tailor': task<TailorRequest, unknown>(TAILOR_SYSTEM, tailorPrompt, TailorSchema, 'Submit the tailoring proposal.', 'high')(client),
  '/api/ai/optimize': task<OptimizeRequest, unknown>(OPTIMIZE_SYSTEM, optimizePrompt, OptimizeSchema, 'Submit the optimized section.')(client),
  '/api/ai/material': task<MaterialRequest, unknown>(MATERIAL_SYSTEM, materialPrompt, MaterialSchema, 'Submit the drafted material.')(client),
  '/api/ai/fact': task<FactDetectRequest, unknown>(FACT_SYSTEM, factPrompt, FactDetectionSchema, 'Submit the fact check.', 'low')(client),
  '/api/ai/extract-facts': task<{ profile: string }, unknown>(EXTRACT_SYSTEM, (r) => `<profile>\n${r.profile}\n</profile>`, ExtractFactsSchema, 'Submit the extracted facts.')(client),
  '/api/ai/draft-unit': task<DraftUnitRequest, unknown>(DRAFT_SYSTEM, draftPrompt, DraftUnitSchema, 'Submit the drafted bullet.', 'low')(client),
  '/api/ai/parse-resume': task<ParseResumeRequest, unknown>(PARSE_SYSTEM, parsePrompt, ParsedResumeSchema, 'Submit the parsed résumé.')(client),
  '/api/ai/plan': async (body) => {
    const req = body as PlanRequest
    return runWithSubmit(client(), {
      system: PLAN_SYSTEM,
      prompt: planPrompt(req),
      serverTools: [],
      submitName: 'submit_plan',
      submitDescription: 'Submit the structured search plan.',
      schema: AgentPlanSchema,
      effort: 'low',
    })
  },
  '/api/ai/opportunity': async (body) => {
    const req = body as OpportunityAnalyzeRequest
    const canFetch = !req.opportunity.jd.trim() && /^https?:\/\//.test(req.opportunity.sourceUrl)
    return runWithSubmit(client(), {
      system: OPPORTUNITY_SYSTEM,
      prompt: opportunityPrompt(req),
      serverTools: canFetch ? [{ type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 2 }] : [],
      submitName: 'submit_analysis',
      submitDescription: 'Submit the opportunity analysis.',
      schema: OpportunityAnalysisSchema,
      effort: 'medium',
    })
  },
  '/api/ai/message': async (body) => {
    const req = body as RecruiterMessageRequest
    return runWithSubmit(client(), {
      system: MESSAGE_SYSTEM,
      prompt: messagePrompt(req),
      serverTools: [],
      submitName: 'submit_message',
      submitDescription: 'Submit the drafted recruiter message.',
      schema: RecruiterMessageSchema,
      effort: 'low',
    })
  },
  '/api/ai/search': async (body) => {
    const req = body as SearchRequest
    return runWithSubmit(client(), {
      system: SEARCH_SYSTEM,
      prompt: searchPrompt({ ...req, limit: Math.min(Math.max(req.limit || 8, 1), 20) }),
      // Fetch opens each posting so its full JD comes in with it.
      serverTools: [
        { type: 'web_search_20260209', name: 'web_search', max_uses: 12 },
        { type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 20 },
      ],
      maxTokens: 32000,
      submitName: 'submit_opportunities',
      submitDescription: 'Submit the open roles you found for the candidate.',
      schema: SearchResultSchema,
      effort: 'medium',
    })
  },
  '/api/ai/analyze': async (body) => {
    const req = body as AnalyzeRequest
    const canFetch = !req.job.jd.trim() && /^https?:\/\//.test(req.job.link)
    return runWithSubmit(client(), {
      system: ANALYZE_SYSTEM,
      prompt: analyzePrompt(req),
      serverTools: canFetch ? [{ type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 2 }] : [],
      submitName: 'submit_analysis',
      submitDescription: 'Submit the fit analysis for this job.',
      schema: FitAnalysisSchema,
      effort: 'medium',
    })
  },
}
}
