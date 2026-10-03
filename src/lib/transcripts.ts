// Interview transcripts. The raw text is preserved exactly as imported; the
// user corrects segments (text, speaker, question boundaries) and every review
// uses the corrected segments, never the raw text.
export type Speaker = 'interviewer' | 'user' | 'unknown'

export interface TranscriptSegment {
  id: string
  speaker: Speaker
  /** The label as written in the source ("Interviewer", "Alice", "面试官"…). */
  label: string
  /** Seconds from the start, when the source had timestamps. */
  startTime: number | null
  endTime: number | null
  text: string
  /** An interviewer question starts here (user-correctable). */
  question: boolean
}

/** Provider output for a transcribed recording, kept exactly as returned (never edited). */
export interface ProviderSegment {
  speaker: string
  start: number | null
  end: number | null
  text: string
}

export interface InterviewTranscript {
  id: string
  interviewId: string
  sourceType: 'paste' | 'txt' | 'vtt' | 'srt' | 'audio'
  fileName: string
  /** Exactly as imported — never modified after cleaning or correction. */
  rawText: string
  /** Sprint 6B: the recording this was transcribed from ('' for pasted/uploaded text). */
  recordingId: string
  /** What the audio captured. "microphone" means only the user's side may be present. */
  captureSource: 'microphone' | 'tab_audio' | 'uploaded_file' | ''
  provider: string
  providerSegments: ProviderSegment[]
  language: 'en' | 'zh' | 'mixed'
  segments: TranscriptSegment[]
  createdAt: number
  updatedAt: number
}

const INTERVIEWER = /^(interviewer|面试官|hr|recruiter|hiring manager|hm|q|问|考官|主面|面试人)$/i
const USER = /^(user|me|i|candidate|interviewee|a|答|我|候选人|应聘者|本人)$/i

export function speakerFromLabel(label: string): Speaker {
  const l = label.trim().replace(/[[\]()（）]/g, '')
  if (INTERVIEWER.test(l)) return 'interviewer'
  if (USER.test(l)) return 'user'
  return 'unknown'
}

const TS = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,]\d{1,3})?`
const toSec = (h: string | undefined, m: string, s: string) => (Number(h) || 0) * 3600 + Number(m) * 60 + Number(s)

/** "[00:37] Interviewer: …", "(1:05) 我：…", "Interviewer 00:37: …" */
const LINE = new RegExp(String.raw`^\s*(?:[\[(（]?${TS}[\])）]?\s*[-–]?\s*)?([^:：\[\]()]{1,30}?)\s*(?:[\[(（]?${TS}[\])）]?)?\s*[:：]\s*(.*)$`)
const CUE = new RegExp(String.raw`^\s*${TS}\s*-->\s*${TS}`)
const VOICE = /^<v\s+([^>]+)>(.*?)(?:<\/v>)?$/i

const QUESTION_RE = /[?？]\s*$|^(what|why|how|when|where|which|who|can you|could you|would you|tell me|walk me|describe|give me|have you|do you|did you|are you|is there)\b|(吗|呢|什么|为什么|怎么|如何|哪|多少|是否|介绍|讲讲|说说|聊聊|谈谈)|^请/i

export const looksLikeQuestion = (text: string) => QUESTION_RE.test(text.trim())

function seg(label: string, text: string, start: number | null, end: number | null): TranscriptSegment {
  const speaker = speakerFromLabel(label)
  return { id: crypto.randomUUID(), speaker, label: label.trim(), startTime: start, endTime: end, text: text.trim(), question: speaker === 'interviewer' && looksLikeQuestion(text) }
}

/**
 * Split a transcript into speaker segments. Supports "Speaker: text" lines
 * (optionally timestamped) and WebVTT / SRT cues. Unlabelled lines continue the
 * previous segment. Speaker detection is a guess the user can correct.
 */
export const parseTranscript = (raw: string) => parseTranscriptReport(raw).segments

/** Segments plus how many lines could not be read (subtitle text outside any cue). */
export function parseTranscriptReport(raw: string): { segments: TranscriptSegment[]; skipped: number } {
  const out: TranscriptSegment[] = []
  const lines = raw.replace(/\r\n?/g, '\n').split('\n')
  // WebVTT / SRT: text belongs to the cue above it; anything outside a cue is malformed.
  const subtitles = /^\s*WEBVTT/.test(raw) || lines.some((l) => CUE.test(l))
  let cue: { start: number; end: number } | null = null
  let cueOpen = false
  let skipped = 0
  for (const lineRaw of lines) {
    const line = lineRaw.trim()
    if (!line) {
      cueOpen = false
      continue
    }
    if (line === 'WEBVTT' || /^\d+$/.test(line) || /^NOTE\b/.test(line)) continue
    const c = CUE.exec(line)
    if (c) {
      cue = { start: toSec(c[1], c[2], c[3]), end: toSec(c[4], c[5], c[6]) }
      cueOpen = true
      continue
    }
    if (subtitles && !cueOpen) {
      skipped++
      continue
    }
    const v = VOICE.exec(line)
    const m = v ? null : LINE.exec(line)
    const label = v ? v[1] : m ? m[4] : ''
    const text = v ? v[2] : m ? m[8] : line
    const ts = m && m[3] ? toSec(m[1], m[2], m[3]) : m && m[7] ? toSec(m[5], m[6], m[7]) : null
    const start = ts ?? cue?.start ?? null
    const end = cue?.end ?? null
    const prev = out.at(-1)
    // A real speaker label (short, not a sentence) starts a new segment.
    if (label && label.split(/\s+/).length <= 4 && !/[.。!?？]/.test(label)) {
      if (prev && prev.label === label.trim() && start == null && cue == null) prev.text = `${prev.text} ${text.trim()}`.trim()
      else out.push(seg(label, text, start, end))
    } else if (prev) {
      prev.text = `${prev.text} ${line}`.trim()
      if (cue) prev.endTime = cue.end
    } else {
      out.push(seg('', line, start, end))
    }
    cue = null
  }
  // Two voices and one is recognised: the other is most likely the other side. Still a guess the user can correct.
  const labels = [...new Set(out.map((s) => s.label).filter(Boolean))]
  if (labels.length === 2) {
    const known = out.find((s) => s.speaker !== 'unknown')
    if (known) for (const s of out) if (s.speaker === 'unknown' && s.label && s.label !== known.label) s.speaker = known.speaker === 'user' ? 'interviewer' : 'user'
  }
  // Re-evaluate question flags once segments are complete.
  for (const s of out) s.question = s.speaker === 'interviewer' && looksLikeQuestion(s.text)
  return { segments: out, skipped }
}

export interface Exchange {
  index: number
  question: string
  questionSegmentIds: string[]
  answer: string
  answerSegmentIds: string[]
  /** Interviewer remarks or questions inside the answer (follow-ups or interruptions). */
  interjections: number
  /** Seconds, from timestamps; null when the transcript has none. */
  durationSeconds: number | null
  /** Answer pieces with their start (seconds from the answer's start). */
  pieces: Array<{ text: string; start: number | null }>
  /** A follow-up to the previous question (same topic, asked right after). */
  followUp: boolean
}

const FOLLOW_UP = /^(and|so|what about|how about|can you (elaborate|go deeper|expand)|could you (elaborate|give)|tell me more|why did you|what did you personally|具体|那|能不能(详细|具体)|再说说|展开|为什么当时|你自己)/i

/** Question → answer exchanges from corrected segments. */
export function buildExchanges(segments: TranscriptSegment[]): Exchange[] {
  const out: Exchange[] = []
  let cur: Exchange | null = null
  let answerStart: number | null = null
  // Interviewer remarks count as interjections only if the answer continues afterwards
  // (a closing "Great, thanks." is not an interruption).
  let pending = 0
  const close = (nextStart: number | null) => {
    if (!cur) return
    const lastIdx = segments.findLastIndex((s) => cur!.answerSegmentIds.includes(s.id))
    // The answer runs until whoever speaks next (or the cue's end time).
    const after = segments.slice(lastIdx + 1).find((s) => s.startTime != null)
    const end = after?.startTime ?? segments[lastIdx]?.endTime ?? nextStart ?? null
    cur.durationSeconds = answerStart != null && end != null && end > answerStart ? Math.round(end - answerStart) : null
    out.push(cur)
    cur = null
    answerStart = null
  }
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]
    if (s.speaker === 'interviewer' && s.question) {
      pending = 0
      close(s.startTime)
      cur = { index: out.length + 1, question: s.text, questionSegmentIds: [s.id], answer: '', answerSegmentIds: [], interjections: 0, durationSeconds: null, pieces: [], followUp: out.length > 0 && FOLLOW_UP.test(s.text.trim()) }
      continue
    }
    if (!cur) continue
    if (s.speaker === 'interviewer') {
      // Before any answer, it's part of the question; afterwards, an interjection.
      if (!cur.answerSegmentIds.length) {
        cur.question = `${cur.question} ${s.text}`.trim()
        cur.questionSegmentIds.push(s.id)
      } else pending++
      continue
    }
    if (answerStart == null) answerStart = s.startTime
    cur.interjections += pending
    pending = 0
    cur.answer = `${cur.answer} ${s.text}`.trim()
    cur.answerSegmentIds.push(s.id)
    cur.pieces.push({ text: s.text, start: s.startTime != null && answerStart != null ? s.startTime - answerStart : null })
  }
  close(null)
  return out
}

/** The corrected text, for display and export. Raw text stays untouched. */
export const cleanedText = (segments: TranscriptSegment[]) => segments.map((s) => `${s.label || s.speaker}: ${s.text}`).join('\n')

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function parseTranscripts(raw: unknown): InterviewTranscript[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) =>
    r && typeof r.id === 'string' && typeof r.rawText === 'string'
      ? [
          {
            id: r.id,
            interviewId: str(r.interviewId),
            sourceType: ['txt', 'vtt', 'srt', 'audio'].includes(r.sourceType) ? r.sourceType : 'paste',
            fileName: str(r.fileName),
            rawText: r.rawText,
            recordingId: str(r.recordingId),
            captureSource: ['microphone', 'tab_audio', 'uploaded_file'].includes(r.captureSource) ? r.captureSource : '',
            provider: str(r.provider),
            providerSegments: Array.isArray(r.providerSegments)
              ? r.providerSegments.flatMap((s: Record<string, unknown>) => (s && typeof s.text === 'string' ? [{ speaker: str(s.speaker), start: numOrNull(s.start), end: numOrNull(s.end), text: s.text }] : []))
              : [],
            language: r.language === 'zh' || r.language === 'mixed' ? r.language : 'en',
            segments: Array.isArray(r.segments)
              ? r.segments.flatMap((s: Record<string, unknown>) =>
                  s && typeof s.id === 'string'
                    ? [
                        {
                          id: s.id,
                          speaker: s.speaker === 'interviewer' || s.speaker === 'user' ? s.speaker : 'unknown',
                          label: str(s.label),
                          startTime: numOrNull(s.startTime),
                          endTime: numOrNull(s.endTime),
                          text: str(s.text),
                          question: s.question === true,
                        } satisfies TranscriptSegment,
                      ]
                    : [],
                )
              : [],
            createdAt: Number(r.createdAt) || Date.now(),
            updatedAt: Number(r.updatedAt) || Date.now(),
          } satisfies InterviewTranscript,
        ]
      : [],
  )
}

/**
 * A transcript from provider output. The provider's text is the raw text; segments
 * start with the provider's speaker labels ("Speaker 1"…) and speaker "unknown" —
 * the user maps labels to Interviewer / You. Nothing is guessed from a microphone-only capture.
 */
export function transcriptFromProvider(x: {
  id: string
  interviewId: string
  recordingId: string
  fileName: string
  captureSource: InterviewTranscript['captureSource']
  provider: string
  language: InterviewTranscript['language']
  rawText: string
  segments: ProviderSegment[]
}): InterviewTranscript {
  const now = Date.now()
  return {
    id: x.id,
    interviewId: x.interviewId,
    sourceType: 'audio',
    fileName: x.fileName,
    rawText: x.rawText,
    recordingId: x.recordingId,
    captureSource: x.captureSource,
    provider: x.provider,
    providerSegments: x.segments.map((s) => ({ ...s })),
    language: x.language,
    segments: x.segments.map((s) => ({ id: crypto.randomUUID(), speaker: 'unknown', label: s.speaker, startTime: s.start, endTime: s.end, text: s.text, question: false })),
    createdAt: now,
    updatedAt: now,
  }
}
