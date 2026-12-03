import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { httpAi } from '../src/panel/ai'
import type { AiClient, PageTransport } from '../src/panel/api'
import { ApplicationAnswersSchema, type ApplicationAnswersRequest } from '../../src/lib/schemas'
import { Panel } from '../src/panel/Panel'
import type { PageAssistant } from '../src/core/assistant'
import type { PageSnapshot } from '../src/core/types'
import { harnessStore } from './store'
import { httpCopilot, type CopilotClient } from '../src/panel/copilotApi'
import { localCopilotStore } from '../src/panel/copilotStore'
import { CopilotAnalysisSchema } from '../../src/lib/copilot'
import '../src/panel/panel.css'

const page = new URLSearchParams(location.search).get('page') ?? 'greenhouse'
const frame = document.getElementById('page') as HTMLIFrameElement
frame.src = `./pages/${page}.html`

/** In-process transport: the panel drives the PageAssistant inside the mock page's iframe. */
function harnessTransport(): PageTransport {
  const listeners = new Set<(s: PageSnapshot) => void>()
  const pa = async (): Promise<PageAssistant> => {
    for (let i = 0; i < 100; i++) {
      const w = frame.contentWindow as (Window & { __ymPage?: PageAssistant }) | null
      if (w?.__ymPage) {
        if (!(w.__ymPage as unknown as { __hooked?: boolean }).__hooked) {
          ;(w.__ymPage as unknown as { __hooked?: boolean }).__hooked = true
          w.__ymPage.onChange(() => listeners.forEach((fn) => fn(w.__ymPage!.current())))
        }
        return w.__ymPage
      }
      await new Promise((r) => setTimeout(r, 50))
    }
    throw new Error('page agent not loaded')
  }
  frame.addEventListener('load', () => void pa().then((p) => listeners.forEach((fn) => fn(p.scan()))))
  return {
    configure: async (profile, ctx) => (await pa()).configure(profile, ctx),
    rescan: async () => (await pa()).scan(),
    insert: async (id, v) => (await pa()).insert(id, v),
    fillConfirmed: async () => (await pa()).fillConfirmed(),
    skip: async (id) => (await pa()).skip(id),
    reset: async (id) => (await pa()).reset(id),
    reveal: async (id) => (await pa()).reveal(id),
    subscribe: (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    sitePermission: async () => null,
    requestSitePermission: async () => true,
  }
}

/**
 * Test-only AI modes: "offline" = the Career Workspace is unreachable; "mock" = a canned
 * draft (validated by the same schema) that records the request, to check what would be sent.
 */
const aiMode = new URLSearchParams(location.search).get('ai')
const ai: AiClient =
  aiMode === 'offline'
    ? { status: async () => 'unavailable', draft: async () => Promise.reject(new Error('offline')) }
    : aiMode === 'mock'
      ? {
          status: async () => 'connected',
          draft: async (req: ApplicationAnswersRequest) => {
            ;(window as unknown as { __lastAiRequest: ApplicationAnswersRequest }).__lastAiRequest = req
            return ApplicationAnswersSchema.parse({
              answers: req.questions.map((q) => ({ id: q.id, text: `[MOCK DRAFT] ${req.job.role} at ${req.job.company}: ${req.facts[0] ?? ''}`, points: [`Used: ${req.facts[0] ?? 'no facts'}`], needsUserInput: ['[a result you can share]'] })),
            })
          },
        }
      : httpAi(() => location.origin)

/** "&copilot=mock" = a canned result labelled MOCK (provider "mock"); default = the real local Copilot server. */
const copilot: CopilotClient =
  new URLSearchParams(location.search).get('copilot') === 'mock'
    ? {
        status: async () => ({ provider: 'claude-cli', ready: true, authMethod: 'mock' }),
        analyze: async (req) => ({
          requestId: req.requestId,
          provider: 'mock',
          model: 'mock',
          durationMs: 0,
          result: CopilotAnalysisSchema.parse({
            recommendation: 'confirm_first',
            oneLine: '[MOCK] Simulated result for UI testing.',
            fitScore: 50,
            confidence: 'low',
            scoreBasis: '[MOCK]',
            jdLimited: true,
            extracted: { company: req.meta.company, role: req.meta.role, location: req.meta.location },
            eligibility: [{ item: '[MOCK] Work authorisation', status: 'unknown', source: 'unverified', verifyQuestion: '[MOCK] Ask the recruiter.' }],
            requirements: [],
            strengths: ['[MOCK] strength'],
            gaps: ['[MOCK] gap'],
            unknowns: [],
            opportunity: { growth: 'unknown', compensation: 'unknown', brand: 'unknown', lifestyle: 'unknown', decisiveUnknown: 'unknown' },
            draft: { kind: 'none', language: 'en', text: '' },
          }),
        }),
        chat: async (req) => ({ requestId: req.requestId, provider: 'mock', model: 'mock', durationMs: 0, reply: '[MOCK] Simulated follow-up reply.' }),
        reassess: async (req) => ({ requestId: req.requestId, provider: 'mock', model: 'mock', durationMs: 0, result: { ...req.previous, oneLine: '[MOCK] Reassessed.' }, changes: [{ aspect: 'other', change: '[MOCK] Simulated change.', evidence: '[C1]' }] }),
      }
    : httpCopilot(() => location.origin)

createRoot(document.getElementById('panel')!).render(
  <StrictMode>
    <Panel transport={harnessTransport()} store={harnessStore} ai={ai} copilot={{ client: copilot, store: localCopilotStore }} />
  </StrictMode>,
)
