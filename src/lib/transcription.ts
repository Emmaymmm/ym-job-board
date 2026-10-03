// Transcription service boundary. The app is not tied to one vendor: a
// provider turns an audio/video file into a transcript the user can correct.
// No provider is configured yet, so audio is accepted as a local reference only
// and the user pastes or uploads the transcript text.
import { CodedError } from './errors'
import type { Speaker } from './transcripts'

export interface TranscriptionResult {
  language: 'en' | 'zh' | 'mixed'
  rawText: string
  segments: Array<{ speaker: Speaker; label: string; startTime: number | null; endTime: number | null; text: string }>
  /** 0–1, when the provider reports it. */
  confidence: number | null
}

export interface TranscriptionProvider {
  id: string
  /** Shown before upload, so the user knows where the file goes. */
  destination: string
  transcribe: (file: File) => Promise<TranscriptionResult>
}

const providers: TranscriptionProvider[] = []

/** Register a provider (e.g. a local Whisper server or a cloud API) — none ships with Sprint 5. */
export const registerTranscriptionProvider = (p: TranscriptionProvider) => void providers.push(p)
export const transcriptionProvider = (): TranscriptionProvider | null => providers[0] ?? null

/** Only called after an explicit user action that names where the file is sent. */
export async function transcribeInterview(file: File): Promise<TranscriptionResult> {
  const p = transcriptionProvider()
  if (!p) throw new CodedError('transcription_unavailable')
  return p.transcribe(file)
}

export const AUDIO_TYPES = '.mp3,.m4a,.wav,.mp4,audio/mpeg,audio/mp4,audio/wav,audio/x-m4a,video/mp4'
export const TEXT_TYPES = '.txt,.md,.vtt,.srt,text/plain,text/vtt'

/** Read an uploaded transcript file. Unsupported types are refused with a clear message. */
export async function readTranscriptFile(file: File): Promise<{ text: string; sourceType: 'txt' | 'vtt' | 'srt' }> {
  const name = file.name.toLowerCase()
  if (!/\.(txt|md|vtt|srt)$/.test(name) && !file.type.startsWith('text/')) throw new CodedError('unsupported_file')
  return { text: await file.text(), sourceType: name.endsWith('.vtt') ? 'vtt' : name.endsWith('.srt') ? 'srt' : 'txt' }
}
