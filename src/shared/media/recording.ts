// Interview recordings: the metadata model shared by the Career Workspace and
// the Interview Companion extension. Only metadata lives in normal storage —
// the audio itself is kept in IndexedDB (see mediaStore.ts), never in
// localStorage, chrome.storage or the JSON backup.

/** Where the audio came from. Tab audio is reserved: it is not implemented (see README). */
export type CaptureSource = 'microphone' | 'tab_audio' | 'uploaded_file'
export type RecordingStatus = 'recording' | 'paused' | 'stopped' | 'processing' | 'ready' | 'failed'
export type TranscriptionStatus = 'none' | 'queued' | 'uploading' | 'processing' | 'completed' | 'failed'
/** Practice recordings never flow into a real interview's review. */
export type RecordingPurpose = 'real_interview' | 'practice'
export type LanguageHint = 'auto' | 'en' | 'zh' | 'mixed'
export const LANGUAGE_HINTS: readonly LanguageHint[] = ['auto', 'en', 'zh', 'mixed']

export interface InterviewRecording {
  id: string
  interviewId: string
  purpose: RecordingPurpose
  /** Practice: the question this answer was recorded for. */
  questionId: string
  sourceType: CaptureSource
  status: RecordingStatus
  mimeType: string
  fileName: string
  fileSize: number
  durationSeconds: number
  startedAt: number
  stoppedAt: number
  /** IndexedDB key of the media; '' once the media was deleted (the metadata and transcript can stay). */
  localAssetRef: string
  transcriptionStatus: TranscriptionStatus
  transcriptId: string
  provider: string
  /** Error code (recorder or transcription), translated by the UI. */
  error: string
  languageHint: LanguageHint
  /** The user's own note (round, focus…). Never mixed into the transcript. */
  notes: string
  /** Recorded in the Career Workspace or handed over by the extension. */
  origin: 'app' | 'extension'
  /** Temporary retention: the media is removed after this time unless the user keeps it (0 = keep). */
  deleteAfter: number
  createdAt: number
  updatedAt: number
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d)

export function parseRecordings(raw: unknown): InterviewRecording[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string') return []
    return [
      {
        id: r.id,
        interviewId: str(r.interviewId),
        purpose: oneOf(r.purpose, ['real_interview', 'practice'] as const, 'real_interview'),
        questionId: str(r.questionId),
        sourceType: oneOf(r.sourceType, ['microphone', 'tab_audio', 'uploaded_file'] as const, 'uploaded_file'),
        status: oneOf(r.status, ['recording', 'paused', 'stopped', 'processing', 'ready', 'failed'] as const, 'stopped'),
        mimeType: str(r.mimeType),
        fileName: str(r.fileName),
        fileSize: num(r.fileSize),
        durationSeconds: num(r.durationSeconds),
        startedAt: num(r.startedAt),
        stoppedAt: num(r.stoppedAt),
        localAssetRef: str(r.localAssetRef),
        transcriptionStatus: oneOf(r.transcriptionStatus, ['none', 'queued', 'uploading', 'processing', 'completed', 'failed'] as const, 'none'),
        transcriptId: str(r.transcriptId),
        provider: str(r.provider),
        error: str(r.error),
        languageHint: oneOf(r.languageHint, LANGUAGE_HINTS, 'auto'),
        notes: str(r.notes),
        origin: r.origin === 'extension' ? 'extension' : 'app',
        deleteAfter: num(r.deleteAfter),
        createdAt: num(r.createdAt) || Date.now(),
        updatedAt: num(r.updatedAt) || Date.now(),
      } satisfies InterviewRecording,
    ]
  })
}

// --- Formats -------------------------------------------------------------------

/** Accepted uploads. MP4 is accepted (audio track is used by providers that support it). */
export const MEDIA_EXTENSIONS = ['mp3', 'm4a', 'wav', 'webm', 'mp4'] as const
export const MEDIA_ACCEPT = '.mp3,.m4a,.wav,.webm,.mp4,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav,audio/webm,video/webm,video/mp4'
const MIME_BY_EXT: Record<(typeof MEDIA_EXTENSIONS)[number], string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', webm: 'audio/webm', mp4: 'video/mp4' }
const MIME_OK = /^(audio\/(mpeg|mp3|mp4|x-m4a|m4a|wav|x-wav|wave|webm)|video\/(webm|mp4))$/i

export const fileExt = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''

export type MediaCheck = { ok: true; mimeType: string } | { ok: false; error: 'unsupported_media' | 'empty_file' | 'file_too_large' }

/** Validate an uploaded file by extension and type. `maxBytes` is the storage limit (provider limits are checked separately). */
export function checkMediaFile(file: { name: string; type: string; size: number }, maxBytes: number): MediaCheck {
  const ext = fileExt(file.name)
  const known = (MEDIA_EXTENSIONS as readonly string[]).includes(ext)
  if (!known && !MIME_OK.test(file.type)) return { ok: false, error: 'unsupported_media' }
  // A known extension with an unrelated type (e.g. a renamed PDF) is refused too.
  if (file.type && !MIME_OK.test(file.type) && !/^application\/octet-stream$/i.test(file.type)) return { ok: false, error: 'unsupported_media' }
  if (!file.size) return { ok: false, error: 'empty_file' }
  if (file.size > maxBytes) return { ok: false, error: 'file_too_large' }
  return { ok: true, mimeType: MIME_OK.test(file.type) ? file.type : MIME_BY_EXT[ext as keyof typeof MIME_BY_EXT] }
}

export const extForMime = (mime: string) => (/mp4|m4a/.test(mime) ? (mime.startsWith('video') ? 'mp4' : 'm4a') : /mpeg|mp3/.test(mime) ? 'mp3' : /wav/.test(mime) ? 'wav' : /ogg/.test(mime) ? 'ogg' : 'webm')

/** "MiniMax_AI_Solutions_Hiring_Manager_2026-10-18.webm" — letters (any script), digits, - and _ only. */
export function recordingFileName(parts: Array<string | undefined>, date: string, ext: string): string {
  const clean = parts
    .map((p) => (p ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, ''))
    .filter(Boolean)
    .join('_')
    .slice(0, 120)
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ''
  return `${[clean || 'Recording', d].filter(Boolean).join('_')}.${ext.replace(/[^a-z0-9]/gi, '') || 'webm'}`
}

export const fmtClock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`
}

export const fmtBytes = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${n > 0 ? Math.max(1, Math.round(n / 1024)) : 0} KB`)

// --- Meeting pages ---------------------------------------------------------------

export type MeetingHost = 'meet' | 'zoom' | 'teams'

/** Known web meeting hosts (URL only — nothing on the page is read). Desktop Zoom/Teams apps are out of reach of a browser. */
export function meetingHost(url: string): MeetingHost | null {
  try {
    const h = new URL(url).hostname
    if (h === 'meet.google.com') return 'meet'
    if (h === 'zoom.us' || h.endsWith('.zoom.us')) return 'zoom'
    if (h === 'teams.microsoft.com') return 'teams'
  } catch {
    // not a URL
  }
  return null
}

/** A comparable meeting identity: Meet code, Zoom meeting number, or the Teams join path. */
export function meetingKey(url: string): string {
  const host = meetingHost(url)
  if (!host) return ''
  try {
    const u = new URL(url)
    if (host === 'meet') {
      const code = u.pathname.match(/^\/([a-z]{3,4}-[a-z]{4}-[a-z]{3,4})(?:$|[/?])/i)?.[1]
      return code ? `meet:${code.toLowerCase()}` : ''
    }
    if (host === 'zoom') {
      // /j/123, /s/123, /wc/123/join, /wc/join/123, /my/name
      const id = u.pathname.match(/\/(?:j|s|w|wc(?:\/join)?)\/(\d{9,12})/)?.[1]
      if (id) return `zoom:${id}`
      const personal = u.pathname.match(/^\/my\/([\w.-]+)/)?.[1]
      return personal ? `zoom:my:${personal.toLowerCase()}` : ''
    }
    // Teams: the meetup-join path identifies the meeting; query strings (context, tenant) vary.
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, '')
    return /meetup-join|\/meet\//i.test(path) ? `teams:${path.toLowerCase()}` : ''
  } catch {
    return ''
  }
}

/** Interviews whose meeting link matches the page. Never auto-selected when there are several. */
export function matchMeeting<T extends { meetingUrl: string }>(url: string, interviews: T[]): T[] {
  const key = meetingKey(url)
  return key ? interviews.filter((i) => i.meetingUrl && meetingKey(i.meetingUrl) === key) : []
}
