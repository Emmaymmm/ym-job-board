// Transcription service boundary. The Interview Workspace is not tied to one
// vendor: it talks to a TranscriptionProvider, and the default provider is the
// Career Workspace's local server, which holds the vendor credentials and calls
// the configured adapter (server/transcription.ts). Audio goes only to that
// transcription service — never to Claude. Only the resulting transcript can
// reach the existing interview analysis, and only when the user asks.
import { CodedError } from './errors'
import type { LanguageHint } from '../shared/media/recording'

export interface TranscriptionCapabilities {
  timestamps: boolean
  speakerDiarization: boolean
  languageDetection: boolean
  /** Largest file the provider accepts. */
  maxBytes: number
}

export interface TranscriptionStatus {
  configured: boolean
  /** Adapter id, e.g. "openai-compatible". */
  provider: string
  /** Human-readable name and where files go, shown before upload. */
  label: string
  destination: string
  capabilities: TranscriptionCapabilities
  /** What the provider keeps, in plain words (never a claim the API cannot back). */
  retention: string
}

export interface TranscriptionSegmentOut {
  /** The provider's speaker label ("Speaker 1"…), '' without diarization. */
  speaker: string
  start: number | null
  end: number | null
  text: string
}

export interface TranscriptionResult {
  rawText: string
  language: string
  duration: number | null
  segments: TranscriptionSegmentOut[]
  speakers: string[]
  timestamps: boolean
  providerMetadata: Record<string, string | number | boolean>
}

export interface TranscribeInput {
  recordingId: string
  blob: Blob
  fileName: string
  languageHint: LanguageHint
  speakerDiarization: boolean
  /** Upload progress (0–1), then "processing" once the provider has the file. */
  onStage?: (stage: 'uploading' | 'processing', progress?: number) => void
}

export interface TranscriptionProvider {
  id: string
  status: () => Promise<TranscriptionStatus>
  isConfigured: () => Promise<boolean>
  getCapabilities: () => Promise<TranscriptionCapabilities>
  transcribe: (input: TranscribeInput) => Promise<TranscriptionResult>
}

export const NOT_CONFIGURED: TranscriptionStatus = {
  configured: false,
  provider: '',
  label: '',
  destination: '',
  capabilities: { timestamps: false, speakerDiarization: false, languageDetection: false, maxBytes: 0 },
  retention: '',
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function parseStatus(raw: unknown): TranscriptionStatus {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const c = (r.capabilities && typeof r.capabilities === 'object' ? r.capabilities : {}) as Record<string, unknown>
  if (r.configured !== true) return NOT_CONFIGURED
  return {
    configured: true,
    provider: String(r.provider ?? ''),
    label: String(r.label ?? ''),
    destination: String(r.destination ?? ''),
    capabilities: { timestamps: c.timestamps === true, speakerDiarization: c.speakerDiarization === true, languageDetection: c.languageDetection === true, maxBytes: num(c.maxBytes) ?? 0 },
    retention: String(r.retention ?? ''),
  }
}

/** Validate what the server returned before anything is saved. */
export function parseResult(raw: unknown): TranscriptionResult {
  const r = (raw && typeof raw === 'object' ? raw : null) as Record<string, unknown> | null
  if (!r || typeof r.rawText !== 'string' || !Array.isArray(r.segments)) throw new CodedError('bad_result')
  const segments = r.segments.flatMap((s): TranscriptionSegmentOut[] => {
    const x = (s && typeof s === 'object' ? s : null) as Record<string, unknown> | null
    return x && typeof x.text === 'string' && x.text.trim() ? [{ speaker: typeof x.speaker === 'string' ? x.speaker : '', start: num(x.start), end: num(x.end), text: x.text.trim() }] : []
  })
  const meta = (r.providerMetadata && typeof r.providerMetadata === 'object' ? r.providerMetadata : {}) as Record<string, unknown>
  return {
    rawText: r.rawText,
    language: typeof r.language === 'string' ? r.language : '',
    duration: num(r.duration),
    segments,
    speakers: [...new Set(segments.map((s) => s.speaker).filter(Boolean))],
    timestamps: segments.some((s) => s.start != null),
    providerMetadata: Object.fromEntries(Object.entries(meta).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v))) as Record<string, string | number | boolean>,
  }
}

/** The local Career Workspace server. The provider secret stays in that Node process. */
export function localServerProvider(base = ''): TranscriptionProvider {
  let cached: Promise<TranscriptionStatus> | null = null
  const status = () => {
    cached ??= fetch(`${base}/api/transcription/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then(parseStatus)
      .catch(() => NOT_CONFIGURED)
      .finally(() => setTimeout(() => (cached = null), 15000))
    return cached
  }
  return {
    id: 'local-server',
    status,
    isConfigured: async () => (await status()).configured,
    getCapabilities: async () => (await status()).capabilities,
    transcribe: (input) =>
      new Promise<TranscriptionResult>((resolve, reject) => {
        const q = new URLSearchParams({ recordingId: input.recordingId, fileName: input.fileName, languageHint: input.languageHint, diarize: input.speakerDiarization ? '1' : '0' })
        // XHR rather than fetch: upload progress is the one progress signal every provider has.
        const xhr = new XMLHttpRequest()
        xhr.open('POST', `${base}/api/transcription/transcribe?${q}`)
        xhr.setRequestHeader('Content-Type', input.blob.type || 'application/octet-stream')
        xhr.upload.onprogress = (e) => input.onStage?.('uploading', e.lengthComputable ? e.loaded / e.total : undefined)
        xhr.upload.onload = () => input.onStage?.('processing')
        xhr.onerror = () => reject(new CodedError('unreachable'))
        xhr.ontimeout = () => reject(new CodedError('timeout'))
        xhr.onload = () => {
          let data: unknown = null
          try {
            data = JSON.parse(xhr.responseText)
          } catch {
            // handled below
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              resolve(parseResult(data))
            } catch (e) {
              reject(e)
            }
            return
          }
          const d = (data ?? {}) as { error?: unknown; code?: unknown }
          if (d.code === 'file_too_large') return reject(new CodedError('file_too_large'))
          if (d.code === 'transcription_unavailable' || xhr.status === 404) return reject(new CodedError('transcription_unavailable'))
          reject(new CodedError('transcription_failed', typeof d.error === 'string' ? d.error : `HTTP ${xhr.status}`))
        }
        input.onStage?.('uploading', 0)
        xhr.send(input.blob)
      }),
  }
}

let provider: TranscriptionProvider = localServerProvider()
/** Swap the provider (another backend, or a test double in a harness). */
export const setTranscriptionProvider = (p: TranscriptionProvider) => void (provider = p)
export const transcriptionProvider = () => provider

/** Only called after an explicit user action that names where the file is sent. */
export async function transcribeInterview(input: TranscribeInput): Promise<TranscriptionResult> {
  if (!(await provider.isConfigured())) throw new CodedError('transcription_unavailable')
  return provider.transcribe(input)
}

export const TEXT_TYPES = '.txt,.md,.vtt,.srt,text/plain,text/vtt'

/** Read an uploaded transcript file. Unsupported types are refused with a clear message. */
export async function readTranscriptFile(file: File): Promise<{ text: string; sourceType: 'txt' | 'vtt' | 'srt' }> {
  const name = file.name.toLowerCase()
  if (!/\.(txt|md|vtt|srt)$/.test(name) && !file.type.startsWith('text/')) throw new CodedError('unsupported_file')
  return { text: await file.text(), sourceType: name.endsWith('.vtt') ? 'vtt' : name.endsWith('.srt') ? 'srt' : 'txt' }
}
