// Studio task service: Claude through the local AI server, or labelled demo rules.
import { interviewApi, studioApi } from './api'
import {
  demoDeepDive,
  demoDetectPatterns,
  demoExtractQuestions,
  demoGamePlan,
  demoImproveAnswer,
  demoInterviewerQuestions,
  demoLikelyQuestions,
  demoOptimizeAnswer,
  demoReviewInterview,
  demoReviewPractice,
  demoStoryVersion,
  demoSuggestStories,
} from './demoInterview'
import { demoBreakdown, demoParseGoal } from './demoGoals'
import { demoDetectFact, demoDraftUnit, demoExtractFacts, demoJd, demoMaterial, demoOptimize, demoParseResume, demoTailor } from './demoStudio'

export type StudioMode = 'claude' | 'demo'
/** claude = real AI; demo = server reachable, no API key; offline = AI server not reachable. */
export type AiMode = StudioMode | 'offline'

const wrap = <A extends unknown[], R>(fn: (...a: A) => R) => (...a: A) => Promise.resolve().then(() => fn(...a))

export const studioAgents = {
  claude: studioApi,
  demo: {
    analyzeJd: wrap(demoJd),
    tailor: wrap(demoTailor),
    optimize: wrap(demoOptimize),
    material: wrap(demoMaterial),
    detectFact: wrap(demoDetectFact),
    extractFacts: wrap((req: { profile: string }) => demoExtractFacts(req.profile)),
    draftUnit: wrap(demoDraftUnit),
    parseResume: wrap(demoParseResume),
    parseGoal: wrap(demoParseGoal),
    breakdownGoal: wrap(demoBreakdown),
  },
} satisfies Record<StudioMode, typeof studioApi>

export type StudioAgent = typeof studioApi

/** Interview Intelligence tasks: Claude, or conservative demo rules (also used when the AI server is offline). */
export const interviewAgents = {
  claude: interviewApi,
  demo: {
    gamePlan: wrap(demoGamePlan),
    suggestStories: wrap(demoSuggestStories),
    likelyQuestions: wrap(demoLikelyQuestions),
    interviewerQuestions: wrap(demoInterviewerQuestions),
    deepDive: wrap(demoDeepDive),
    storyVersion: wrap(demoStoryVersion),
    optimizeAnswer: wrap(demoOptimizeAnswer),
    reviewPractice: wrap(demoReviewPractice),
    extractQuestions: wrap(demoExtractQuestions),
    reviewInterview: wrap(demoReviewInterview),
    improveAnswer: wrap(demoImproveAnswer),
    detectPatterns: wrap(demoDetectPatterns),
  },
} satisfies Record<StudioMode, typeof interviewApi>

export type InterviewAgent = typeof interviewApi
