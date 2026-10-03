import { createContext, useContext, useEffect, useState } from 'react'
import type { TranscriptionStatus } from '../lib/transcription'
import type { ChunkSession } from '../shared/media/mediaStore'
import { elapsedMs, type RecorderErrorCode, type RecorderState, type StopReason } from '../shared/media/recorder'
import type { InterviewRecording, LanguageHint, RecordingPurpose } from '../shared/media/recording'

export interface RecordingSettings {
  /** When the one-time recording disclosure was acknowledged (0 = not yet). */
  consentAt: number
  /** Keep the media after a successful transcription (off = temporary retention). */
  keepAfterTranscription: boolean
  /** Temporary retention when not kept, in days. */
  retentionDays: number
  languageHint: LanguageHint
  /** Ask the provider to separate speakers, when it can. */
  speakerSeparation: boolean
  /** Largest file accepted into this device's storage. Provider limits are checked separately. */
  maxStorageMB: number
}

export const DEFAULT_RECORDING_SETTINGS: RecordingSettings = { consentAt: 0, keepAfterTranscription: false, retentionDays: 7, languageHint: 'auto', speakerSeparation: true, maxStorageMB: 500 }

export function parseRecordingSettings(raw: unknown): RecordingSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<RecordingSettings>
  const d = DEFAULT_RECORDING_SETTINGS
  return {
    consentAt: Number(r.consentAt) || 0,
    keepAfterTranscription: r.keepAfterTranscription === true,
    retentionDays: Math.min(90, Math.max(1, Number(r.retentionDays) || d.retentionDays)),
    languageHint: (['auto', 'en', 'zh', 'mixed'] as const).includes(r.languageHint as LanguageHint) ? (r.languageHint as LanguageHint) : d.languageHint,
    speakerSeparation: r.speakerSeparation !== false,
    maxStorageMB: Math.min(4096, Math.max(25, Number(r.maxStorageMB) || d.maxStorageMB)),
  }
}

/** The recording in progress, with what it belongs to. */
export interface LiveRecording extends RecorderState {
  interviewId: string
  purpose: RecordingPurpose
  questionId: string
}

export interface StartInput {
  interviewId: string
  purpose: RecordingPurpose
  questionId?: string
  languageHint?: LanguageHint
  notes?: string
}

export type MicPermission = 'granted' | 'denied' | 'prompt' | 'unknown'

export interface RecordingContextValue {
  recordings: InterviewRecording[]
  settings: RecordingSettings
  setSettings: (fn: (s: RecordingSettings) => RecordingSettings) => void
  live: LiveRecording
  /** Why the last recording ended, when it was not the user (device lost, disk full…). */
  lastStop: { recordingId: string; reason: StopReason } | null
  clearLastStop: () => void
  support: { supported: boolean; mimeType: string; reason?: RecorderErrorCode }
  micPermission: MicPermission
  transcription: TranscriptionStatus
  refreshTranscription: () => void
  /** Interrupted recordings with chunks on disk. */
  incomplete: ChunkSession[]
  progress: Record<string, { stage: 'queued' | 'uploading' | 'processing'; progress?: number }>

  /** From a click only: asks for the microphone and starts. Throws RecorderError. */
  start: (x: StartInput) => Promise<string>
  pause: () => void
  resume: () => void
  stop: () => void
  /** Attach an existing file (validated). Returns the recording id. Throws CodedError. */
  upload: (interviewId: string, file: File, opts?: { purpose?: RecordingPurpose; notes?: string; languageHint?: LanguageHint }) => Promise<string>
  /** A recording handed over by the extension (blob already received). */
  importExternal: (meta: InterviewRecording, blob: Blob) => Promise<void>
  mediaUrl: (id: string) => Promise<string | null>
  download: (id: string) => Promise<void>
  deleteRecording: (id: string, opts: { transcript: boolean }) => Promise<void>
  keepRecording: (id: string) => void
  update: (id: string, patch: Partial<InterviewRecording>) => void
  /** Transcribe; real interviews get (or update) their InterviewTranscript. Returns the raw text. */
  transcribe: (id: string, opts?: { replaceTranscript?: boolean }) => Promise<string>
  recover: (id: string) => Promise<void>
  discard: (id: string) => Promise<void>
  fileNameFor: (r: InterviewRecording) => string
}

export const RecordingContext = createContext<RecordingContextValue | null>(null)

export function useRecording(): RecordingContextValue {
  const ctx = useContext(RecordingContext)
  if (!ctx) throw new Error('useRecording must be used inside <RecordingProvider>')
  return ctx
}

/** Seconds recorded so far, ticking while recording. */
export function useElapsed(live: Pick<RecorderState, 'activeMs' | 'resumedAt' | 'status'>): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (live.status !== 'recording') return
    const t = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(t)
  }, [live.status])
  return Math.floor(elapsedMs(live, Math.max(now, live.resumedAt)) / 1000)
}
