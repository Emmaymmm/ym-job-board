// Interview Companion state in chrome.storage.local (metadata only — the audio is
// in the extension's IndexedDB). The background worker records what the offscreen
// recorder reports; the side panel reads it, so an active recording is still shown
// after the panel is closed and reopened.
import type { AutofillInterview, RecordingTransfer } from '../../../src/shared/autofill'
import type { LanguageHint } from '../../../src/shared/media/recording'

export interface InterviewLabel {
  company: string
  role: string
  round: string
}

export interface ActiveRecording {
  recordingId: string
  interviewId: string
  label: InterviewLabel
  status: 'starting' | 'recording' | 'paused' | 'stopping'
  startedAt: number
  activeMs: number
  resumedAt: number
  languageHint: LanguageHint
  notes: string
}

export interface CompanionRecording extends RecordingTransfer {
  label: InterviewLabel
  /** saved = only here; queued = waiting for the Career Workspace; delivered = stored there (removed here). */
  state: 'saved' | 'queued' | 'delivered'
  error: string
  createdAt: number
}

export interface CompanionState {
  consentAt: number
  active: ActiveRecording | null
  recordings: CompanionRecording[]
  /** Quick-created interviews, until the next sync from the Career Workspace includes them. */
  drafts: AutofillInterview[]
  selectedInterviewId: string
  languageHint: LanguageHint
  lastStop: { recordingId: string; reason: string } | null
}

export const emptyCompanion = (): CompanionState => ({ consentAt: 0, active: null, recordings: [], drafts: [], selectedInterviewId: '', languageHint: 'auto', lastStop: null })

export interface CompanionStore {
  get: () => Promise<CompanionState>
  update: (fn: (s: CompanionState) => CompanionState) => Promise<CompanionState>
  subscribe: (fn: (s: CompanionState) => void) => () => void
}

const KEY = 'ym_companion'
const migrate = (raw: unknown): CompanionState => ({ ...emptyCompanion(), ...((raw && typeof raw === 'object' ? raw : {}) as Partial<CompanionState>) })

export const chromeCompanionStore: CompanionStore = {
  get: async () => migrate((await chrome.storage.local.get(KEY))[KEY]),
  update: async (fn) => {
    const next = fn(migrate((await chrome.storage.local.get(KEY))[KEY]))
    await chrome.storage.local.set({ [KEY]: next })
    return next
  },
  subscribe: (fn) => {
    const l = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[KEY]) fn(migrate(changes[KEY].newValue))
    }
    chrome.storage.onChanged.addListener(l)
    return () => chrome.storage.onChanged.removeListener(l)
  },
}

/** Panel/background ↔ offscreen recorder messages. */
export type RecMessage =
  | { ns: 'ym-rec'; to: 'bg'; type: 'start'; recordingId: string; interviewId: string; label: InterviewLabel; languageHint: LanguageHint; notes: string }
  | { ns: 'ym-rec'; to: 'bg' | 'offscreen'; type: 'pause' | 'resume' | 'stop' | 'status' }
  | { ns: 'ym-rec'; to: 'offscreen'; type: 'start'; recordingId: string; meta: Record<string, string> }
  | { ns: 'ym-rec'; to: 'bg'; type: 'state'; state: { status: string; recordingId: string; activeMs: number; resumedAt: number; startedAt: number } }
  | { ns: 'ym-rec'; to: 'bg'; type: 'finished'; recordingId: string; mimeType: string; size: number; durationSeconds: number; startedAt: number; stoppedAt: number; reason: string }
  | { ns: 'ym-rec'; to: 'bg'; type: 'failed'; recordingId: string; code: string }
  | { ns: 'ym-rec'; to: 'bg'; type: 'delivered'; recordingIds: string[] }

export type StartReply = { ok: true } | { ok: false; error: string }
