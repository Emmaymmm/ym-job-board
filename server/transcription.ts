// Local transcription endpoints, mounted on the Vite dev/preview server like
// server/ai.ts. The provider credentials stay in this Node process; the browser
// and the extension only ever talk to /api/transcription/*. Audio is sent to the
// configured transcription adapter only — this module never calls Claude.
//
// Configure in .env.local:
//   TRANSCRIPTION_PROVIDER=openai-compatible
//   TRANSCRIPTION_API_KEY=...
//   TRANSCRIPTION_BASE_URL=https://api.openai.com/v1   (any OpenAI-compatible /audio/transcriptions server)
//   TRANSCRIPTION_MODEL=whisper-1                       (gpt-4o-transcribe-diarize for speaker separation)
//   TRANSCRIPTION_MAX_MB=25                             (the provider's upload limit)
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Connect, Plugin } from 'vite'

export interface AdapterCapabilities {
  timestamps: boolean
  speakerDiarization: boolean
  languageDetection: boolean
  maxBytes: number
}

export interface AdapterInput {
  audio: Buffer
  mimeType: string
  fileName: string
  /** ISO-639-1 code, or '' to let the provider detect it (auto / mixed). */
  language: string
  speakerDiarization: boolean
}

export interface AdapterOutput {
  rawText: string
  language: string
  duration: number | null
  segments: Array<{ speaker: string; start: number | null; end: number | null; text: string }>
  providerMetadata: Record<string, string | number | boolean>
}

/** One vendor behind the boundary. Add another adapter here; the app does not change. */
export interface TranscriptionAdapter {
  id: string
  label: string
  destination: string
  retention: string
  isConfigured: () => boolean
  getCapabilities: () => AdapterCapabilities
  transcribe: (input: AdapterInput) => Promise<AdapterOutput>
}

class HttpError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** OpenAI's /audio/transcriptions and the many servers that copy it (local Whisper servers, Groq…). */
export function openAiCompatibleAdapter(env: Record<string, string | undefined>, fetchImpl: typeof fetch = fetch): TranscriptionAdapter {
  const key = env.TRANSCRIPTION_API_KEY ?? ''
  const base = (env.TRANSCRIPTION_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const model = env.TRANSCRIPTION_MODEL || 'whisper-1'
  const maxBytes = Math.round((Number(env.TRANSCRIPTION_MAX_MB) || 25) * 1024 * 1024)
  const diarizeModel = /diariz/i.test(model)
  // whisper-1 returns segment timestamps (verbose_json); gpt-4o-transcribe returns text only.
  const verbose = !diarizeModel && !/^gpt-4o/i.test(model)
  let host = base
  try {
    host = new URL(base).host
  } catch {
    // shown as given
  }
  return {
    id: 'openai-compatible',
    label: `${model} · ${host}`,
    destination: host,
    retention:
      'The file is sent to this provider for transcription only. This app keeps no copy there and calls no deletion API, because the transcription endpoint does not create a stored file to delete; the provider’s own data-retention policy applies.',
    isConfigured: () => !!key || /^http:\/\/(localhost|127\.0\.0\.1)/.test(base),
    getCapabilities: () => ({ timestamps: verbose || diarizeModel, speakerDiarization: diarizeModel, languageDetection: verbose, maxBytes }),
    transcribe: async (input) => {
      const form = new FormData()
      form.append('file', new Blob([new Uint8Array(input.audio)], { type: input.mimeType || 'application/octet-stream' }), input.fileName || 'recording.webm')
      form.append('model', model)
      if (input.language) form.append('language', input.language)
      if (diarizeModel) {
        form.append('response_format', input.speakerDiarization ? 'diarized_json' : 'json')
        form.append('chunking_strategy', 'auto')
      } else if (verbose) {
        form.append('response_format', 'verbose_json')
        form.append('timestamp_granularities[]', 'segment')
      } else form.append('response_format', 'json')
      const r = await fetchImpl(`${base}/audio/transcriptions`, { method: 'POST', headers: key ? { Authorization: `Bearer ${key}` } : {}, body: form })
      const data = (await r.json().catch(() => null)) as Record<string, unknown> | null
      if (!r.ok) {
        const msg = (data?.error as { message?: string } | undefined)?.message
        throw new HttpError(r.status === 413 ? 413 : 502, `Transcription provider error (${r.status})${msg ? `: ${msg}` : ''}`, r.status === 413 ? 'file_too_large' : 'transcription_failed')
      }
      if (!data || typeof data.text !== 'string') throw new HttpError(502, 'The transcription provider returned an unexpected result.', 'transcription_failed')
      // Speaker letters/ids as the provider gave them become "Speaker 1, 2…" in order of appearance.
      const order: string[] = []
      const speakerName = (raw: unknown) => {
        if (typeof raw !== 'string' && typeof raw !== 'number') return ''
        const k = String(raw)
        if (!order.includes(k)) order.push(k)
        return `Speaker ${order.indexOf(k) + 1}`
      }
      const segs = Array.isArray(data.segments) ? (data.segments as Array<Record<string, unknown>>) : []
      const segments = segs.flatMap((s) => (typeof s?.text === 'string' && s.text.trim() ? [{ speaker: speakerName(s.speaker), start: num(s.start), end: num(s.end), text: s.text.trim() }] : []))
      return {
        rawText: data.text,
        language: typeof data.language === 'string' ? data.language : '',
        duration: num(data.duration),
        segments: segments.length ? segments : [{ speaker: '', start: null, end: null, text: data.text.trim() }],
        providerMetadata: { model, host, speakersDetected: order.length },
      }
    },
  }
}

function pickAdapter(env: Record<string, string | undefined>): TranscriptionAdapter | null {
  const p = (env.TRANSCRIPTION_PROVIDER ?? '').trim().toLowerCase()
  if (p === 'openai' || p === 'openai-compatible') return openAiCompatibleAdapter(env)
  return null
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(data))
}

/** Read the raw upload, refusing anything past the provider's limit as soon as it is exceeded. */
function readBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? 0)
    if (declared > maxBytes) return reject(new HttpError(413, 'File too large for the current transcription provider.', 'file_too_large'))
    const parts: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > maxBytes) {
        req.destroy()
        reject(new HttpError(413, 'File too large for the current transcription provider.', 'file_too_large'))
      } else parts.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(parts)))
    req.on('error', reject)
  })
}

const LANGUAGE: Record<string, string> = { en: 'en', zh: 'zh' }

export function transcriptionServer(env: Record<string, string>, adapterOverride?: TranscriptionAdapter | null): Plugin {
  const merged = { ...env, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('TRANSCRIPTION_'))) }
  const adapter = adapterOverride === undefined ? pickAdapter(merged) : adapterOverride

  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const path = req.url?.split('?')[0]
    if (req.method === 'GET' && path === '/api/transcription/status') {
      // Configured or not, and what the provider can do — never the key.
      if (!adapter || !adapter.isConfigured()) return send(res, 200, { configured: false })
      return send(res, 200, { configured: true, provider: adapter.id, label: adapter.label, destination: adapter.destination, capabilities: adapter.getCapabilities(), retention: adapter.retention })
    }
    if (req.method !== 'POST' || path !== '/api/transcription/transcribe') return next()
    if (!adapter || !adapter.isConfigured()) return send(res, 404, { error: 'Transcription is not configured.', code: 'transcription_unavailable' })
    const q = new URL(req.url ?? '', 'http://local').searchParams
    readBody(req, adapter.getCapabilities().maxBytes)
      .then((audio) => {
        if (!audio.length) throw new HttpError(400, 'Empty file.', 'empty_file')
        return adapter.transcribe({
          audio,
          mimeType: String(req.headers['content-type'] ?? ''),
          fileName: (q.get('fileName') ?? '').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 120) || 'recording.webm',
          language: LANGUAGE[q.get('languageHint') ?? ''] ?? '',
          speakerDiarization: q.get('diarize') === '1',
        })
      })
      .then((out) => send(res, 200, out))
      .catch((err) => {
        const e = err instanceof HttpError ? err : new HttpError(502, err instanceof Error ? err.message : 'Transcription failed', 'transcription_failed')
        // Status only — never the audio or the transcript.
        console.error(`[transcription] ${e.status} ${e.code ?? ''}`)
        send(res, e.status, { error: e.message, code: e.code })
      })
  }

  return {
    name: 'ym-transcription-server',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  }
}
