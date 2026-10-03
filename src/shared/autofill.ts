// Shared between the Career Workspace and the Application Assistant extension.
// The extension never reads the app's storage: the app builds this sanitized
// Autofill Profile and hands it over explicitly ("Sync to Extension").

export const AUTOFILL_SCHEMA = 1
export const EXTENSION_VERSION = '0.2.0'

/** window.postMessage tags on the app's own origin (bridge content script ↔ app). */
export const APP_SOURCE = 'ym-career-workspace'
export const EXT_SOURCE = 'ym-application-assistant'

export type Market = 'cn' | 'my'
export type Lang = 'en' | 'zh'

/** Confirmed by the user in the app's Application Profile. Only fields an application form asks for. */
export interface AutofillPersonal {
  firstName: string
  lastName: string
  preferredName: string
  email: string
  /** e.g. "+60" */
  phoneCountryCode: string
  /** Local part, as the user wrote it, e.g. "12 345 6789". */
  phoneNumber: string
  city: string
  country: string
  address: string
  linkedin: string
  website: string
  portfolio: string
  github: string
}

/** Dates are "YYYY-MM" or "YYYY" — never guessed to a day. */
export interface AutofillEducation {
  school: string
  degree: string
  major: string
  start: string
  end: string
}

export interface AutofillExperience {
  company: string
  title: string
  start: string
  end: string
  current: boolean
  summary: string
}

/** One Answer Library question with its market-specific values (never collapsed into one). */
export interface AutofillAnswer {
  key: string
  kind: 'factual' | 'open'
  label: { en: string; zh: string }
  values: Partial<Record<Market | 'any', string>>
}

export interface AutofillResumeRef {
  id: string
  name: string
  language: Lang
  track: string
  kind: 'base' | 'tailored'
  applicationId: string
  market: Market | ''
  updatedAt: number
}

/** Just enough to recognise the page's application and draft job-specific answers. */
export interface AutofillApplication {
  id: string
  company: string
  role: string
  location: string
  link: string
  sourceUrl: string
  status: string
  market: Market
  language: Lang | ''
  /** The résumé chosen in Application Studio (tailored copy first). */
  resumeId: string
  /** Trimmed; only for applications not yet submitted. */
  jd: string
}

export interface AutofillFact {
  id: string
  category: string
  subject: string
  text: string
}

export interface AutofillStory {
  id: string
  title: string
  summary: string
  tags: string[]
}

/**
 * Sprint 6B: just enough for the Interview Companion to show and match an interview.
 * Never transcripts, reviews, notes or Career Brain content.
 */
export interface AutofillInterview {
  id: string
  applicationId: string
  company: string
  role: string
  round: string
  /** Local "YYYY-MM-DD" / "HH:MM", '' when unknown. */
  date: string
  time: string
  meetingUrl: string
  status: string
  hasTranscript: boolean
  recordings: number
}

export interface AutofillProfile {
  schema: number
  generatedAt: number
  /** Content hash; the app compares it to detect "Outdated". */
  profileVersion: string
  appLanguage: Lang
  personal: AutofillPersonal
  education: AutofillEducation[]
  experiences: AutofillExperience[]
  skills: string[]
  applicationAnswers: AutofillAnswer[]
  resumeReferences: AutofillResumeRef[]
  applications: AutofillApplication[]
  facts: AutofillFact[]
  stories: AutofillStory[]
  /** Sprint 6B (optional for older extensions/profiles). */
  interviews?: AutofillInterview[]
}

export type ProfileContent = Omit<AutofillProfile, 'generatedAt' | 'profileVersion'>

/** Stable FNV-1a hash of the content (key order normalised). */
export function profileHash(content: ProfileContent): string {
  const stable = (v: unknown): string =>
    Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v as object).sort().map((k) => `${k}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v)
  const s = stable(content)
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 16777619)
    h2 = Math.imul(h2 ^ c, 2246822519)
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`
}

/** Actions the extension queues; the app applies them the next time it is open. */
export type PendingAction =
  | { id: string; at: number; kind: 'mark_applied'; applicationId: string }
  | { id: string; at: number; kind: 'create_application'; draft: { company: string; role: string; location: string; link: string; jd: string; market: Market } }
  | { id: string; at: number; kind: 'save_material'; applicationId: string; question: string; content: string; language: Lang; engine: 'ai' | 'manual' }
  /** A reusable factual value the user corrected on a form — confirmed again in the app before it changes anything. */
  | { id: string; at: number; kind: 'profile_update'; field: string; label: string; from: string; to: string }
  | { id: string; at: number; kind: 'answer_update'; key: string; market: Market | 'any'; label: string; from: string; to: string }
  /** Interview Companion quick-create; the id is chosen by the extension so a recording can reference it. */
  | { id: string; at: number; kind: 'create_interview'; draft: { id: string; applicationId: string; company: string; role: string; round: string; date: string; meetingUrl: string } }
  /** A finished recording waiting in the extension. The app asks for the media, stores it, then acknowledges. */
  | { id: string; at: number; kind: 'attach_recording'; recording: RecordingTransfer }

/** Recording metadata handed from the extension to the app (the media follows separately). */
export interface RecordingTransfer {
  id: string
  interviewId: string
  purpose: 'real_interview' | 'practice'
  sourceType: 'microphone'
  mimeType: string
  fileSize: number
  durationSeconds: number
  startedAt: number
  stoppedAt: number
  languageHint: 'auto' | 'en' | 'zh' | 'mixed'
  notes: string
}

export type AppMessage =
  | { source: typeof APP_SOURCE; type: 'hello' }
  | { source: typeof APP_SOURCE; type: 'sync'; profile: AutofillProfile }
  | { source: typeof APP_SOURCE; type: 'ack'; actionIds: string[]; created?: Array<{ actionId: string; applicationId: string }> }
  /** Ask the extension for a recording's media (after an attach_recording action). */
  | { source: typeof APP_SOURCE; type: 'media-request'; recordingId: string }

export type ExtMessage =
  | { source: typeof EXT_SOURCE; type: 'present'; version: string; syncedVersion: string; syncedAt: number }
  | { source: typeof EXT_SOURCE; type: 'synced'; profileVersion: string; at: number }
  | { source: typeof EXT_SOURCE; type: 'actions'; actions: PendingAction[] }
  /** The media itself, as a Blob (structured clone on the app's own window). */
  | { source: typeof EXT_SOURCE; type: 'media'; recordingId: string; blob: Blob }
  | { source: typeof EXT_SOURCE; type: 'media-error'; recordingId: string; error: string }
