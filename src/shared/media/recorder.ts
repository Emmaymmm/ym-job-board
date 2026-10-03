// Microphone recorder shared by the Career Workspace and the extension's
// offscreen document. It only starts from an explicit call (a user's click),
// writes MediaRecorder timeslices to IndexedDB as they arrive (a long interview
// is never held only in memory), and stops safely when the microphone goes away.
import { mediaStore, QUOTA_MIN_BYTES, storageEstimate } from './mediaStore'

export type RecorderErrorCode = 'unsupported' | 'permission_denied' | 'no_device' | 'device_busy' | 'storage_full' | 'device_lost' | 'recorder_error' | 'insecure'
export type StopReason = 'user' | 'device_lost' | 'storage_full' | 'recorder_error'

export interface RecorderState {
  status: 'idle' | 'starting' | 'recording' | 'paused' | 'stopping'
  recordingId: string
  mimeType: string
  startedAt: number
  /** Recorded time before the current run (pauses excluded). */
  activeMs: number
  /** When the current run started (0 while paused). */
  resumedAt: number
  bytes: number
}

export interface RecorderResult {
  recordingId: string
  blob: Blob
  mimeType: string
  durationSeconds: number
  startedAt: number
  stoppedAt: number
  reason: StopReason
}

export const IDLE: RecorderState = { status: 'idle', recordingId: '', mimeType: '', startedAt: 0, activeMs: 0, resumedAt: 0, bytes: 0 }

export const elapsedMs = (s: Pick<RecorderState, 'activeMs' | 'resumedAt'>, now = Date.now()) => s.activeMs + (s.resumedAt ? now - s.resumedAt : 0)

export class RecorderError extends Error {
  code: RecorderErrorCode
  constructor(code: RecorderErrorCode) {
    super(code)
    this.code = code
  }
}

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

export function recordingSupport(): { supported: boolean; mimeType: string; reason?: RecorderErrorCode } {
  if (typeof window !== 'undefined' && window.isSecureContext === false) return { supported: false, mimeType: '', reason: 'insecure' }
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return { supported: false, mimeType: '', reason: 'unsupported' }
  const mimeType = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
  return { supported: true, mimeType }
}

export function toRecorderError(e: unknown): RecorderError {
  if (e instanceof RecorderError) return e
  const name = (e as { name?: string } | null)?.name ?? ''
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return new RecorderError('permission_denied')
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return new RecorderError('no_device')
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return new RecorderError('device_busy')
  if (name === 'QuotaExceededError') return new RecorderError('storage_full')
  return new RecorderError('recorder_error')
}

export interface StartOptions {
  recordingId: string
  /** Stored with the chunk session so an interrupted recording can be re-attached. */
  meta: Record<string, string>
  timesliceMs?: number
}

/**
 * One recording at a time. Callers subscribe to state; `onFinish` fires once per
 * recording with the assembled file, whether the user stopped it or the device did.
 */
export class MicRecorder {
  private rec: MediaRecorder | null = null
  private stream: MediaStream | null = null
  private state: RecorderState = IDLE
  private seq = 0
  /** Chunk writes run in order; stop waits for the last one. */
  private writes: Promise<void> = Promise.resolve()
  private writeFailed = false
  private reason: StopReason = 'user'
  private listeners = new Set<(s: RecorderState) => void>()
  private finished: (r: RecorderResult) => void
  private failed: (code: RecorderErrorCode, recordingId: string) => void

  constructor(handlers: { onFinish: (r: RecorderResult) => void; onFailure: (code: RecorderErrorCode, recordingId: string) => void }) {
    this.finished = handlers.onFinish
    this.failed = handlers.onFailure
  }

  get current() {
    return this.state
  }

  subscribe(fn: (s: RecorderState) => void) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  private set(patch: Partial<RecorderState>) {
    this.state = { ...this.state, ...patch }
    for (const fn of this.listeners) fn(this.state)
  }

  /** Must be called from a user action. The browser asks for the microphone only now. */
  async start(opts: StartOptions): Promise<void> {
    if (this.state.status !== 'idle') throw new RecorderError('recorder_error')
    const support = recordingSupport()
    if (!support.supported) throw new RecorderError(support.reason ?? 'unsupported')
    const est = await storageEstimate()
    if (est && est.available < QUOTA_MIN_BYTES) throw new RecorderError('storage_full')
    this.set({ ...IDLE, status: 'starting', recordingId: opts.recordingId })
    let stream: MediaStream
    try {
      // Reasonable defaults only; the browser decides what it supports.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch (e) {
      this.set(IDLE)
      throw toRecorderError(e)
    }
    let rec: MediaRecorder
    try {
      rec = new MediaRecorder(stream, { ...(support.mimeType ? { mimeType: support.mimeType } : {}), audioBitsPerSecond: 64000 })
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop())
      this.set(IDLE)
      throw toRecorderError(e)
    }
    this.stream = stream
    this.rec = rec
    this.seq = 0
    this.writes = Promise.resolve()
    this.writeFailed = false
    this.reason = 'user'
    const id = opts.recordingId
    const mimeType = rec.mimeType || support.mimeType || 'audio/webm'
    const startedAt = Date.now()
    await mediaStore.putSession({ id, mimeType, startedAt, lastChunkAt: startedAt, activeMs: 0, bytes: 0, chunks: 0, meta: opts.meta })

    rec.ondataavailable = (e) => {
      if (!e.data.size) return
      const seq = this.seq++
      const data = e.data
      this.writes = this.writes.then(async () => {
        if (this.writeFailed) return
        try {
          await mediaStore.putChunk(id, seq, data)
          const bytes = this.state.bytes + data.size
          this.set({ bytes })
          await mediaStore.putSession({ id, mimeType, startedAt, lastChunkAt: Date.now(), activeMs: elapsedMs(this.state), bytes, chunks: seq + 1, meta: opts.meta })
        } catch {
          // Disk full (or storage gone): stop now and keep what was saved.
          this.writeFailed = true
          this.stopWith('storage_full')
        }
      })
    }
    rec.onerror = () => this.stopWith('recorder_error')
    rec.onstop = () => void this.finalize()
    // Unplugged microphone, revoked permission, or the device went away.
    for (const t of stream.getAudioTracks()) t.onended = () => this.stopWith('device_lost')

    rec.start(opts.timesliceMs ?? 5000)
    this.set({ status: 'recording', mimeType, startedAt, activeMs: 0, resumedAt: startedAt, bytes: 0 })
  }

  pause() {
    if (this.rec?.state !== 'recording') return
    this.rec.pause()
    this.set({ status: 'paused', activeMs: elapsedMs(this.state), resumedAt: 0 })
  }

  resume() {
    if (this.rec?.state !== 'paused') return
    this.rec.resume()
    this.set({ status: 'recording', resumedAt: Date.now() })
  }

  stop() {
    this.stopWith('user')
  }

  private stopWith(reason: StopReason) {
    if (!this.rec || this.rec.state === 'inactive' || this.state.status === 'stopping') return
    this.reason = reason
    this.set({ status: 'stopping', activeMs: elapsedMs(this.state), resumedAt: 0 })
    try {
      this.rec.stop()
    } catch {
      void this.finalize()
    }
  }

  private async finalize() {
    const { recordingId, mimeType, startedAt, activeMs } = this.state
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.rec = null
    // The final dataavailable fires before stop; wait for every chunk to reach disk.
    await this.writes
    try {
      const blob = await mediaStore.assemble(recordingId, mimeType)
      if (!blob.size) throw new RecorderError('recorder_error')
      await mediaStore.putBlob(recordingId, blob)
      await mediaStore.deleteChunks(recordingId)
      await mediaStore.deleteSession(recordingId)
      this.set(IDLE)
      this.finished({ recordingId, blob, mimeType, durationSeconds: Math.max(1, Math.round(activeMs / 1000)), startedAt, stoppedAt: Date.now(), reason: this.reason })
    } catch (e) {
      // Chunks stay on disk, so the recording can still be recovered later.
      this.set(IDLE)
      this.failed(this.reason === 'user' ? toRecorderError(e).code : this.reason, recordingId)
    }
  }
}

/** Rebuild an interrupted recording from its chunks (tab closed, crash, extension reloaded). */
export async function recoverSession(id: string): Promise<RecorderResult | null> {
  const s = await mediaStore.getSession(id)
  const chunks = await mediaStore.chunks(id)
  if (!chunks.length) return null
  const mimeType = s?.mimeType || chunks[0].type || 'audio/webm'
  const blob = new Blob(chunks, { type: mimeType })
  await mediaStore.putBlob(id, blob)
  await mediaStore.deleteChunks(id)
  await mediaStore.deleteSession(id)
  const startedAt = s?.startedAt ?? Date.now()
  // Without the recorder's clock, the length is what was saved up to the last chunk.
  const durationSeconds = Math.max(1, Math.round((s?.activeMs || (s ? s.lastChunkAt - s.startedAt : 0)) / 1000))
  return { recordingId: id, blob, mimeType, durationSeconds, startedAt, stoppedAt: s?.lastChunkAt ?? Date.now(), reason: 'recorder_error' }
}
