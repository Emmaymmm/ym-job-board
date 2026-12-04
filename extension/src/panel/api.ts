// The side panel talks to three things through these interfaces, so the same
// panel runs in the extension (chrome.* messaging) and in the local test harness.
import type { ApplicationAnswersRequest, ApplicationAnswersResult } from '../../../src/lib/schemas'
import type { AutofillProfile, Lang, PendingAction, ScanContext } from '../../../src/shared/autofill'
import type { AssistContext, FieldState, PageSnapshot } from '../core/types'

export interface PageTransport {
  /** null = no assistant on this page (unsupported page, or no site permission yet). */
  configure: (profile: AutofillProfile | null, ctx: AssistContext) => Promise<PageSnapshot | null>
  rescan: () => Promise<PageSnapshot | null>
  insert: (id: string, value: string) => Promise<boolean>
  fillConfirmed: () => Promise<number>
  skip: (id: string) => Promise<void>
  reset: (id: string) => Promise<void>
  reveal: (id: string) => Promise<void>
  subscribe: (fn: (s: PageSnapshot) => void) => () => void
  /** Generic sites need an explicit per-site grant. */
  sitePermission: () => Promise<{ origin: string; granted: boolean } | null>
  requestSitePermission: () => Promise<boolean>
}

export interface Settings {
  /** Interface + default answer language; "auto" follows the application/form. */
  language: 'auto' | Lang
  /** The only fill mode offered. There is deliberately no auto-submit. */
  fillMode: 'confirmed_only'
  autoOpenPanel: boolean
  showConfidence: boolean
  /** Career Workspace address (AI drafts, "Open résumé"). */
  appUrl: string
  /** Optional external Resume Formatter. */
  formatterUrl: string
}

export const DEFAULT_SETTINGS: Settings = { language: 'auto', fillMode: 'confirmed_only', autoOpenPanel: true, showConfidence: true, appUrl: 'https://emmaymmm.github.io/ym-job-board/preview/10/', formatterUrl: '' }

/** One lightweight record per application page — field states only, never DOM snapshots or values. */
export interface AssistSession {
  id: string
  applicationId: string
  url: string
  atsType: string
  detectedFields: number
  fieldStates: Record<string, FieldState>
  startedAt: number
  updatedAt: number
}

export const STORE_SCHEMA = 1

export interface ExtState {
  schema: number
  profile: AutofillProfile | null
  syncedAt: number
  settings: Settings
  /** Page (url key) → application id, once the user confirmed it. */
  links: Record<string, string>
  pendingActions: PendingAction[]
  /** create_application action id → page url key, until the app reports the new id. */
  pendingCreates: Record<string, string>
  sessions: Record<string, AssistSession>
  /** For "Scan this page": DeepSeek key and job preferences (synced from the app, or the key typed in the panel). */
  scan: ScanContext
}

export const emptyState = (): ExtState => ({ schema: STORE_SCHEMA, profile: null, syncedAt: 0, settings: DEFAULT_SETTINGS, links: {}, pendingActions: [], pendingCreates: {}, sessions: {}, scan: { deepseekKey: '', preferences: '' } })

export interface ExtStore {
  get: () => Promise<ExtState>
  update: (fn: (s: ExtState) => ExtState) => Promise<ExtState>
  subscribe: (fn: (s: ExtState) => void) => () => void
}

export type AiMode = 'connected' | 'demo' | 'unavailable'

export interface AiClient {
  status: () => Promise<AiMode>
  draft: (req: ApplicationAnswersRequest) => Promise<ApplicationAnswersResult>
}
