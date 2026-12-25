// Shapes exchanged with Claude. Shared by the local AI server (vite plugin)
// and the browser, which also uses them to validate pasted agent output.
import { z } from 'zod'

export const FitAnalysisSchema = z.object({
  score: z.number().describe('Overall fit, 0–100.'),
  verdict: z.enum(['strong', 'good', 'stretch', 'weak']),
  summary: z.string().describe('Two or three sentences: should the candidate apply, and why.'),
  matches: z.array(z.string()).describe('Requirements the candidate clearly meets, each tied to evidence from the profile.'),
  gaps: z.array(z.string()).describe('Requirements that are missing or weakly evidenced, with how to address each.'),
  highlights: z.array(z.string()).describe('Specific experiences from the profile to lead with for this role.'),
  resumeAdditions: z
    .array(z.string())
    .describe('Concrete résumé bullet rewrites or additions, grounded in the profile. Mark anything the profile does not prove with "(if true)".'),
  keywords: z.array(z.string()).describe('JD keywords to mirror in the résumé.'),
})
export type FitAnalysisResult = z.infer<typeof FitAnalysisSchema>

/** Where an opportunity was posted. "official" = the company's own careers site. */
export const SOURCE_KINDS = ['boss', 'official', 'linkedin', 'xiaohongshu', 'jobstreet', 'hiredly', 'other'] as const
export type SourceKind = (typeof SOURCE_KINDS)[number]

/** Visa / foreign-candidate support, for China roles. Positive or negative only with evidence in the posting. */
export const VISA_STATES = ['likely_supported', 'likely_not_supported', 'unknown', 'needs_research'] as const
export type VisaState = (typeof VISA_STATES)[number]

/** One posting found by an AI web search (or pasted back from an external agent). */
export const SearchOpportunitySchema = z.object({
  market: z.enum(['cn', 'my']).describe('"cn" for Mainland China, "my" for International (any country outside mainland China).'),
  title: z.string().describe('Job title as written in the posting.'),
  company: z.string(),
  location: z.string(),
  salary: z.string().describe('Empty string if not stated.'),
  sourceKind: z.enum(SOURCE_KINDS).describe('"official" for the company\'s own careers site; "other" if none of the listed sites.'),
  sourceName: z.string().describe('Site the posting was found on, e.g. "BOSS直聘" or "Grab Careers".'),
  sourceUrl: z.string().describe('URL of the posting you actually saw.'),
  postedDate: z.string().describe('YYYY-MM-DD if stated, else empty string.'),
  summary: z.string().describe('One sentence on what the role is.'),
  reasons: z.array(z.string()).describe('Up to three reasons it may fit, each citing the candidate profile.'),
  concern: z.string().describe('The most important gap or concern, or empty string.'),
  visa: z.enum(VISA_STATES).describe('Only likely_supported / likely_not_supported when the posting says so; otherwise unknown.'),
  fitEstimate: z.number().describe('Rough fit estimate 0–100. An estimate, not a measurement.'),
  jd: z
    .string()
    .default('')
    .describe('Full job description copied from the posting page, only when the request asks for it. Empty string if not asked for or the page could not be opened; never reconstructed.'),
})
export type SearchOpportunity = z.infer<typeof SearchOpportunitySchema>

export const SearchResultSchema = z.object({ opportunities: z.array(SearchOpportunitySchema) })

/** Language Claude writes its free-text fields in. */
export type ReplyLanguage = 'en' | 'zh'

export interface StrategyContext {
  targetRoles: string[]
  active: string[]
  exploring: string[]
  avoid: string[]
  locations: string[]
}

export interface MarketSearch {
  market: 'cn' | 'my'
  sources: Array<{ name: string; url: string }>
  keywords: 'both' | 'zh' | 'en'
  strategy: StrategyContext
}

export interface SearchRequest {
  language: ReplyLanguage
  profile: string
  /** The user's latest instruction to the Job Agent, if any. */
  instruction: string
  markets: MarketSearch[]
  /** Recent search feedback, as short sentences. */
  feedback: string[]
  /** "Company — Role" strings to skip (already tracked or hidden). */
  exclude: string[]
  limit: number
}

/** How the Job Agent understood a natural-language instruction. */
export const AgentPlanSchema = z.object({
  summary: z.string().describe('One or two sentences restating what the user asked for.'),
  market: z.enum(['cn', 'my', 'both', 'unchanged']).describe('Market the instruction refers to; "unchanged" if not mentioned.'),
  targetRoles: z.array(z.string()).describe('Target roles named or clearly implied.'),
  locations: z.array(z.string()).describe('Cities or regions named.'),
  sources: z.array(z.enum(SOURCE_KINDS)).describe('Sources the user asked for, if any.'),
  include: z.array(z.string()).describe('Role characteristics to look for, e.g. "client-facing".'),
  exclude: z.array(z.string()).describe('Things to avoid, e.g. "pure sales".'),
  keywordSuggestions: z
    .array(
      z.object({
        text: z.string().describe('A job-title keyword native to the market (Chinese and/or English for China, English for International).'),
        bucket: z.enum(['active', 'exploring']),
        reason: z.string().describe('Why this keyword is related.'),
      }),
    )
    .describe('Related search keywords to propose. The user decides whether to use them.'),
  wantsSearch: z.boolean().describe('True if the user wants roles found now, not just strategy changes.'),
})
export type AgentPlan = z.infer<typeof AgentPlanSchema>

export interface PlanRequest {
  language: ReplyLanguage
  profile: string
  instruction: string
  market: 'cn' | 'my' | 'both'
  strategy: Partial<Record<'cn' | 'my', StrategyContext>>
}

/** Analysis of one opportunity against the profile (Career Brain). */
export const OpportunityAnalysisSchema = z.object({
  roleSummary: z.string().describe('Two or three sentences on what the role actually involves.'),
  fitEstimate: z.number().describe('Rough fit estimate 0–100. An estimate, not a measurement.'),
  strong: z.array(z.string()).describe('Requirements the profile clearly meets, with the evidence.'),
  partial: z.array(z.string()).describe('Requirements the profile meets in part.'),
  gaps: z.array(z.string()).describe('Requirements the profile does not show.'),
  unknowns: z.array(z.string()).describe('Things that matter but neither the JD nor the profile says (e.g. visa, team, hybrid policy).'),
  careerFacts: z.array(z.string()).describe('Facts from the profile most relevant to this role, quoted or closely paraphrased.'),
  projects: z.array(z.string()).describe('Projects from the profile most relevant to this role.'),
  resumeTrack: z.string().describe('Which angle of the candidate’s background a résumé for this role should lead with.'),
  stories: z.array(z.string()).describe('Experiences from the profile worth preparing as interview stories.'),
  visa: z.enum(VISA_STATES).describe('likely_supported / likely_not_supported only when the JD states it; otherwise unknown.'),
  visaEvidence: z.string().describe('The JD wording behind the visa state, or empty string.'),
})
export type OpportunityAnalysisResult = z.infer<typeof OpportunityAnalysisSchema>

export interface OpportunityAnalyzeRequest {
  language: ReplyLanguage
  profile: string
  strategy: StrategyContext
  opportunity: { market: 'cn' | 'my'; title: string; company: string; location: string; sourceUrl: string; jd: string }
}

export interface AnalyzeRequest {
  language: ReplyLanguage
  profile: string
  job: { company: string; role: string; location: string; link: string; jd: string }
}

export const RecruiterMessageSchema = z.object({
  message: z.string().describe('The message, ready to paste. Plain text, no markdown.'),
})

export interface RecruiterMessageRequest {
  profile: string
  market: 'cn' | 'my'
  job: { company: string; role: string; location: string; jd: string }
}

// --- Sprint 3: Application Studio ------------------------------------------

/** Context shared by Studio tasks; callers send only the relevant facts. */
export interface StudioContext {
  language: ReplyLanguage
  /** Short profile notes (basics + preferences), not the whole Career Brain. */
  profileNotes: string
  /** "[id] (category · subject) text" lines. */
  facts: string[]
}

const Evidence = z.object({
  requirement: z.string().describe('The JD requirement, quoted or closely paraphrased.'),
  evidence: z.string().describe('The Career Brain fact that supports it, quoted; empty if none.'),
  factIds: z.array(z.string()).describe('Ids of the supporting facts, from the provided list only.'),
})

export const JdAnalysisSchema = z.object({
  roleSummary: z.string(),
  responsibilities: z.array(z.string()),
  mustHave: z.array(z.string()),
  niceToHave: z.array(z.string()),
  keywords: z.array(z.string()).describe('Important JD keywords, as written in the JD.'),
  priorities: z.array(z.string()).describe('What the hiring team most likely cares about.'),
  strong: z.array(Evidence),
  partial: z.array(Evidence),
  gaps: z.array(z.object({ requirement: z.string(), note: z.string().describe('Only for requirements the facts clearly do not meet.') })),
  unknowns: z.array(z.string()).describe('Requirements with no evidence either way, and things the JD does not say.'),
  relevantFactIds: z.array(z.string()),
  relevantProjects: z.array(z.string()),
  suggestedTrackId: z.string().describe('One of the provided track ids.'),
  trackReason: z.string(),
  suggestedLanguage: z.enum(['en', 'zh', 'undecided']),
  languageReason: z.string(),
  stories: z.array(z.string()).describe('Experiences worth preparing as interview stories.'),
  interviewQuestions: z.array(z.string()).describe('Likely interview questions for this role.'),
})
export type JdAnalysisResult = z.infer<typeof JdAnalysisSchema>

export interface JdRequest extends StudioContext {
  job: { title: string; company: string; market: 'cn' | 'my'; location: string; source: string; jd: string }
  tracks: Array<{ id: string; name: string; description: string }>
}

export const TailorSchema = z.object({
  strategy: z.string().describe('One or two sentences on how this résumé is being tailored.'),
  experienceOrder: z.array(z.string()).describe('Experience entry ids, most relevant first. Same ids as given.'),
  projectOrder: z.array(z.string()).describe('Project entry ids, most relevant first.'),
  rewrites: z.array(
    z.object({
      unitId: z.string(),
      text: z.string().describe('Rewritten wording in the résumé language. Same facts only.'),
      reason: z.string(),
      requirement: z.string().describe('The JD requirement this serves.'),
    }),
  ),
  deemphasize: z.array(z.object({ unitId: z.string(), reason: z.string() })).describe('Low-relevance units the user may want to cut.'),
  missingFacts: z.array(z.object({ factId: z.string(), reason: z.string() })).describe('Relevant Career Brain facts not yet in the résumé.'),
  sectionMoves: z
    .array(z.object({ entryId: z.string(), to: z.enum(['experience', 'projects']), subheading: z.string().describe('The role line in the new section, true to the facts (e.g. "Product Planning & Brand Operations (Contractor)"); empty keeps it.') }))
    .optional()
    .describe('Rarely used. Move a Projects entry to Experience only when the facts say it was paid work (e.g. a contract) and the job is outside mainland China; never present self-initiated work as employment.'),
})
export type TailorResult = z.infer<typeof TailorSchema>

export interface TailorRequest extends StudioContext {
  resumeLanguage: 'en' | 'zh'
  trackName: string
  job: { title: string; company: string; jd: string }
  /** Units AI may rewrite: "[unitId] (section · entry) text". */
  editable: string[]
  /** Confirmed/locked units, for context only — must not be rewritten. */
  protectedUnits: string[]
  entries: { experience: string[]; projects: string[] }
}

export const OptimizeSchema = z.object({
  text: z.string().describe('The improved wording, same facts.'),
  reasons: z.array(z.string()).describe('Why each change helps.'),
})

export interface OptimizeRequest {
  language: 'en' | 'zh'
  section: string
  text: string
  /** Facts this unit is based on — the rewrite may not go beyond them. */
  facts: string[]
  job: { title: string; jd: string } | null
}

export const MaterialSchema = z.object({
  content: z.string().describe('Ready-to-review text. Plain text, no markdown headings.'),
  rationale: z.string().describe('Why these points were chosen.'),
})

export interface MaterialRequest extends StudioContext {
  type: string
  materialLanguage: 'en' | 'zh'
  question: string
  playbook: string[]
  savedAnswer: string
  job: { title: string; company: string; market: 'cn' | 'my'; jd: string }
  resumeText: string
}

export const FactDetectionSchema = z.object({
  isNewFact: z.boolean().describe('True only if the statement adds information not covered by the existing facts.'),
  fact: z.object({ text: z.string(), category: z.enum(['experience', 'project', 'skill', 'education', 'achievement', 'other']), subject: z.string() }),
  matchedFactIds: z.array(z.string()).describe('Existing facts the statement expresses.'),
  reason: z.string(),
})

export interface FactDetectRequest {
  language: ReplyLanguage
  statement: string
  facts: string[]
}

export const ExtractFactsSchema = z.object({
  facts: z.array(z.object({ category: z.enum(['experience', 'project', 'skill', 'education', 'achievement', 'other']), subject: z.string(), text: z.string() })),
})

export const DraftUnitSchema = z.object({ text: z.string(), reason: z.string() })

export interface DraftUnitRequest {
  language: 'en' | 'zh'
  section: string
  facts: string[]
  trackName: string
}

export const ParsedResumeSchema = z.object({
  name: z.string(),
  contact: z.string(),
  summary: z.string(),
  experience: z.array(z.object({ heading: z.string(), subheading: z.string(), dates: z.string(), bullets: z.array(z.object({ text: z.string(), factIds: z.array(z.string()) })) })),
  projects: z.array(z.object({ heading: z.string(), subheading: z.string(), dates: z.string(), bullets: z.array(z.object({ text: z.string(), factIds: z.array(z.string()) })) })),
  education: z.array(z.object({ heading: z.string(), subheading: z.string(), dates: z.string(), bullets: z.array(z.object({ text: z.string(), factIds: z.array(z.string()) })) })),
  skills: z.array(z.string()),
})
export type ParsedResume = z.infer<typeof ParsedResumeSchema>

export interface ParseResumeRequest {
  text: string
  facts: string[]
}

// --- Sprint 4: Goals ---------------------------------------------------------

export const GoalParseSchema = z.object({
  title: z.string().describe('Short goal title, e.g. "Submit 30 applications".'),
  description: z.string(),
  type: z.enum(['quantity', 'milestone', 'learning']),
  category: z.enum(['applications', 'resume', 'interview', 'portfolio', 'project', 'website', 'learning', 'skill', 'certification', 'networking', 'custom']),
  targetValue: z.number().describe('For quantity goals; 0 otherwise.'),
  unit: z.string().describe('e.g. "applications"; empty if none.'),
  deadline: z.string().describe('YYYY-MM-DD, or empty string if no date was given.'),
  progressSource: z.enum(['applications_applied', 'opportunities_reviewed', 'resume_finalized', 'interview_practice_sessions', 'interview_reviews', 'stories_prepared', 'none']),
  market: z.enum(['cn', 'my', 'any']),
  roleHint: z.string().describe('A role or field the user named (e.g. "marketing"); empty if none.'),
})
export type GoalParse = z.infer<typeof GoalParseSchema>

export interface GoalParseRequest {
  language: ReplyLanguage
  text: string
  /** Local date, YYYY-MM-DD, to resolve "this week" or "before November". */
  today: string
}

export const GoalBreakdownSchema = z.object({
  milestones: z.array(z.string()).describe('4–7 concrete checkpoints, in order.'),
})

export interface GoalBreakdownRequest {
  language: ReplyLanguage
  title: string
  description: string
  type: string
  category: string
}

// --- Sprint 5: Interview Intelligence ----------------------------------------

export const QUESTION_CATEGORIES = ['personal', 'behavioral', 'experience', 'product', 'ai', 'technical', 'fde', 'case', 'company', 'role', 'for_interviewer'] as const
export type QuestionCategoryId = (typeof QUESTION_CATEGORIES)[number]
/** Answer qualities checked in practice and review. */
export const CHECK_DIMENSIONS = ['directness', 'structure', 'conciseness', 'ownership', 'evidence', 'result', 'relevance', 'repetition'] as const
export type CheckDimension = (typeof CHECK_DIMENSIONS)[number]
/** Observable answer issues; the basis for recurring patterns. Behaviour, never personality. */
export const ISSUE_KEYS = ['late_direct_answer', 'long_background', 'unclear_ownership', 'missing_evidence', 'missing_result', 'long_answer', 'short_answer', 'repetition', 'fillers', 'weak_role_link'] as const
export type IssueKey = (typeof ISSUE_KEYS)[number]
export const ASK_CATEGORIES = ['role_expectations', 'success_metrics', 'team', 'challenges', 'collaboration', 'priorities', 'next_steps'] as const
export const OPTIMIZE_DIMENSIONS = ['clarity', 'structure', 'directness', 'evidence', 'ownership', 'result', 'relevance', 'length', 'repetition'] as const

export interface InterviewBrief {
  company: string
  role: string
  round: string
  type: string
  interviewLanguage: 'en' | 'zh' | 'mixed'
}

const StoryRec = z.object({
  storyId: z.string().describe('Id from the Story Bank list, or empty string if this experience is not in the Story Bank yet.'),
  title: z.string(),
  whyRelevant: z.string().describe('Why this experience is relevant to this interview, tied to the JD.'),
  proves: z.array(z.string()).describe('What it can demonstrate, e.g. "stakeholder management".'),
  questions: z.array(z.string()).describe('Which likely questions it can answer.'),
})
const LikelyQuestion = z.object({
  question: z.string(),
  category: z.enum(QUESTION_CATEGORIES),
  why: z.string().describe('Why it is worth preparing — hedged, e.g. "the JD emphasises…".'),
  storyIds: z.array(z.string()).describe('Story Bank ids that could answer it, from the list only.'),
})
const AskQuestion = z.object({ question: z.string(), category: z.enum(ASK_CATEGORIES) })

export const GamePlanSchema = z.object({
  testing: z.array(z.string()).describe('What this interview is likely testing. Hedged: "likely", "possible".'),
  focusAreas: z.array(z.object({ area: z.string(), why: z.string() })).describe('What to emphasise.'),
  preparationPriorities: z.array(z.string()).describe('Ordered, concrete preparation steps.'),
  recommendedStories: z.array(StoryRec).describe('Experiences and projects to use, most useful first.'),
  potentialWeakSpots: z.array(z.object({ topic: z.string(), howToPrepare: z.string() })).describe('Gaps worth preparing to explain honestly.'),
  likelyQuestions: z.array(LikelyQuestion),
  questionsToAsk: z.array(AskQuestion),
  avoidOverExplaining: z.array(z.string()).describe('Topics or details not worth spending much time on in this interview.'),
})
export type GamePlanResult = z.infer<typeof GamePlanSchema>

export interface GamePlanRequest {
  language: ReplyLanguage
  interview: InterviewBrief
  jd: string
  /** Studio JD analysis notes (priorities, must-haves, gaps), if any. */
  jdNotes: string[]
  resumeName: string
  resumeText: string
  facts: string[]
  /** "[id] title — summary (tags)" */
  stories: string[]
  /** Stories and questions Application Studio already suggested. */
  studioStories: string[]
  studioQuestions: string[]
  playbook: string[]
  /** Confirmed patterns from previous interviews. */
  learnings: string[]
}

export const StorySuggestSchema = z.object({ recommendations: z.array(StoryRec) })
export interface StorySuggestRequest {
  language: ReplyLanguage
  interview: InterviewBrief
  jd: string
  stories: string[]
}

export const LikelyQuestionsSchema = z.object({ questions: z.array(LikelyQuestion) })
export interface LikelyQuestionsRequest {
  language: ReplyLanguage
  interview: InterviewBrief
  jd: string
  resumeText: string
  facts: string[]
  stories: string[]
  /** Already in the Question Bank for this interview — do not repeat. */
  existing: string[]
}

export const InterviewerQuestionsSchema = z.object({ questions: z.array(AskQuestion) })
export interface InterviewerQuestionsRequest {
  language: ReplyLanguage
  interview: InterviewBrief
  jd: string
  notes: string
}

export const DeepDiveSchema = z.object({
  followUps: z.array(z.string()).describe('One to three probing questions about what is still vague or missing. Questions only — never answers.'),
  possibleFacts: z
    .array(z.object({ text: z.string(), category: z.enum(['experience', 'project', 'skill', 'education', 'achievement', 'other']), subject: z.string(), quote: z.string().describe("The user's own words it came from.") }))
    .describe('New factual claims in the notes that the existing facts do not cover. The user decides whether to keep them.'),
  missing: z.array(z.string()).describe('What is still unclear, e.g. "personal contribution vs. the team".'),
})
export interface DeepDiveRequest {
  language: ReplyLanguage
  story: { title: string; summary: string }
  /** `step` is the Deep Dive step key (context, problem…). */
  notes: Array<{ step: string; prompt: string; answer: string }>
  facts: string[]
}

export const StoryVersionSchema = z.object({
  text: z.string().describe('The spoken answer, in the requested language and depth.'),
  notes: z.string().describe('One sentence on what was kept or left out for this depth.'),
})
export interface StoryVersionRequest {
  language: 'en' | 'zh'
  depth: '30s' | '60s' | '90s' | '2min' | 'deep'
  story: { title: string; summary: string }
  notes: Array<{ step: string; prompt: string; answer: string }>
  facts: string[]
  playbook: string[]
}

export const OptimizeAnswerSchema = z.object({
  text: z.string().describe('The improved answer. Same facts only.'),
  reasons: z.array(z.object({ dimension: z.enum(OPTIMIZE_DIMENSIONS), note: z.string() })),
})
export interface OptimizeAnswerRequest {
  language: 'en' | 'zh'
  kind: 'story' | 'core_answer' | 'answer'
  question: string
  text: string
  facts: string[]
  playbook: string[]
  job: { title: string; company: string; jd: string } | null
}

const Check = z.object({ dimension: z.enum(CHECK_DIMENSIONS), status: z.enum(['clear', 'improve', 'unclear']), note: z.string().describe('Specific and behavioural, e.g. "The result is only mentioned at the end."') })

export const PracticeReviewSchema = z.object({
  summary: z.string(),
  checks: z.array(Check),
  directAnswerQuote: z.string().describe('The sentence where the direct answer to the question begins, copied verbatim from the answer; empty if there is none.'),
  ownershipQuestion: z.string().describe('If personal contribution is unclear, a question asking what the user personally owned; else empty.'),
  strongerStructure: z.string().describe('A stronger structure for this answer, as an outline.'),
  betterStoryId: z.string().describe('A Story Bank id that might work better, or empty.'),
  betterStoryWhy: z.string(),
  issues: z.array(z.enum(ISSUE_KEYS)).describe('Only issues clearly present in this answer.'),
})
export type PracticeReviewResult = z.infer<typeof PracticeReviewSchema>
export interface PracticeReviewRequest {
  language: ReplyLanguage
  question: string
  answer: string
  durationSeconds: number | null
  /** Measured signals (duration, filler counts, "we" vs "I"…) — facts about the text, not judgements. */
  signals: string[]
  job: { title: string; company: string; jd: string } | null
  playbook: string[]
  stories: string[]
}

export const ExtractQuestionsSchema = z.object({
  questions: z.array(
    z.object({
      segmentIds: z.array(z.string()).describe('Ids of the interviewer segments that contain the question.'),
      question: z.string().describe("The interviewer's original wording."),
      canonical: z.string().describe('A short neutral form, e.g. "Tell me about yourself".'),
      category: z.enum(QUESTION_CATEGORIES),
      isFollowUp: z.boolean(),
    }),
  ),
})
export interface ExtractQuestionsRequest {
  language: ReplyLanguage
  /** "[segmentId] Interviewer|User|Unknown: text" */
  segments: string[]
}

const QuestionReviewItem = z.object({
  index: z.number().describe('The exchange index given.'),
  whatWorked: z.array(z.string()),
  couldImprove: z.array(z.string()),
  checks: z.array(Check),
  suggestedStructure: z.string(),
  relevantStoryId: z.string().describe('Story Bank id, or empty.'),
  directAnswerQuote: z.string().describe('Verbatim sentence where the direct answer begins, or empty.'),
  ownershipQuestion: z.string(),
  issues: z.array(z.enum(ISSUE_KEYS)),
})
export const InterviewReviewSchema = z.object({
  summary: z.string(),
  strongMoments: z.array(z.string()),
  areasToImprove: z.array(z.string()),
  topics: z.array(z.object({ topic: z.string(), observation: z.string().describe('Observable only, e.g. "The interviewer asked three follow-up questions."') })),
  missedOpportunities: z.array(z.string()),
  nextPractice: z.array(z.string()),
  questions: z.array(QuestionReviewItem),
})
export type InterviewReviewResult = z.infer<typeof InterviewReviewSchema>
export interface InterviewReviewRequest {
  language: ReplyLanguage
  interview: InterviewBrief
  jd: string
  playbook: string[]
  stories: string[]
  exchanges: Array<{ index: number; question: string; answer: string; durationSeconds: number | null; signals: string[] }>
  /** Observable structure, e.g. "Interviewer asked 3 follow-ups after exchange 2". */
  observations: string[]
}

export const ImprovedAnswerSchema = z.object({
  improvedDraft: z.string().describe('Built only from the actual answer, the facts and the stories given.'),
  notes: z.array(z.string()),
  placeholders: z.array(z.string()).describe('Things the user should fill in (e.g. a missing metric) instead of invented details.'),
})
export interface ImprovedAnswerRequest {
  language: ReplyLanguage
  question: string
  answer: string
  facts: string[]
  stories: string[]
  jd: string
  playbook: string[]
}

export const PatternSchema = z.object({
  patterns: z.array(
    z.object({
      issue: z.enum(ISSUE_KEYS),
      title: z.string(),
      evidenceIds: z.array(z.string()).describe('Observation ids that show it. At least three, from at least two different contexts.'),
      suggestion: z.string(),
      playbookRule: z.string().describe('A short rule the user could add to their Interview Playbook.'),
    }),
  ),
})
export interface PatternRequest {
  language: ReplyLanguage
  /** "[id] (context) issue — note" */
  observations: string[]
}

// --- Sprint 6A: Application Assistant ------------------------------------------

export const ApplicationAnswersSchema = z.object({
  answers: z.array(
    z.object({
      id: z.string().describe('The question id given.'),
      text: z.string().describe('Draft answer in the requested language, within maxLength when given. Empty if the question must be answered by the user (salary, visa, legal, demographic).'),
      points: z.array(z.string()).describe('Which facts or experiences were used and why — shown to the user.'),
      needsUserInput: z.array(z.string()).describe('What only the user can supply, left as [placeholders] in the text.'),
    }),
  ),
})
export type ApplicationAnswersResult = z.infer<typeof ApplicationAnswersSchema>

export interface ApplicationAnswersRequest {
  language: ReplyLanguage
  job: { company: string; role: string; jd: string }
  questions: Array<{ id: string; question: string; maxLength: number | null }>
  /** Relevant confirmed Career Facts only. */
  facts: string[]
  stories: string[]
  /** Saved Answer Library notes for open questions (why company / why role / motivation). */
  savedAnswers: string[]
}
