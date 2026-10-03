// Job Agent service boundary. The UI talks to a JobAgent; today there are two:
//  - claude: the local AI server (Claude, with real web search for `search`)
//  - demo:   local rules, clearly labelled, used when no API key is configured.
// Future connectors (job-board APIs, scheduled searches) plug in here.
import { interpretDemo, analyzeDemo } from './demoAgent'
import { analyzeOpportunityRequest, interpretCommand, searchOpportunities } from './api'
import type { MatchAnalysis } from './opportunities'
import type { AgentPlan, OpportunityAnalyzeRequest, PlanRequest, SearchRequest } from './schemas'
import { clampScore } from './score'
import type { z } from 'zod'
import type { SearchResultSchema } from './schemas'

export type AgentMode = 'claude' | 'demo'

export interface JobAgent {
  mode: AgentMode
  /** Understand a natural-language instruction. */
  interpret: (req: PlanRequest) => Promise<AgentPlan>
  /** Analyse one opportunity against the profile. */
  analyze: (req: OpportunityAnalyzeRequest) => Promise<MatchAnalysis>
  /** Find live postings. Only real integrations implement this; demo never fakes results. */
  search: ((req: SearchRequest) => Promise<z.infer<typeof SearchResultSchema>>) | null
}

export const claudeAgent: JobAgent = {
  mode: 'claude',
  interpret: interpretCommand,
  analyze: async (req) => {
    const r = await analyzeOpportunityRequest(req)
    return { ...r, fitEstimate: clampScore(r.fitEstimate), analyzedAt: Date.now(), engine: 'ai' }
  },
  search: searchOpportunities,
}

export const demoAgent: JobAgent = {
  mode: 'demo',
  interpret: async (req) => interpretDemo(req),
  analyze: async (req) => analyzeDemo(req),
  search: null,
}

export const agentFor = (mode: AgentMode) => (mode === 'claude' ? claudeAgent : demoAgent)
