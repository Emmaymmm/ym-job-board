import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePersistentState } from '../hooks/usePersistentState'
import { useInterviews } from '../interview/context'
import { CodedError } from '../lib/errors'
import { RECORDING_SETTINGS_KEY, RECORDINGS_KEY } from '../lib/storage'
import { NOT_CONFIGURED, transcribeInterview, transcriptionProvider, type TranscriptionStatus } from '../lib/transcription'
import { detectLang } from '../lib/answerSignals'
import { transcriptFromProvider } from '../lib/transcripts'
import { mediaStore, type ChunkSession } from '../shared/media/mediaStore'
import { IDLE, MicRecorder, recordingSupport, recoverSession, type RecorderResult, type StopReason } from '../shared/media/recorder'
import { checkMediaFile, extForMime, parseRecordings, recordingFileName, type InterviewRecording } from '../shared/media/recording'
import { RecordingContext, parseRecordingSettings, type LiveRecording, type MicPermission, type RecordingContextValue } from './context'

const LOCK = 'ym-recording:'
/** One recorder per page. Its callbacks are pointed at the mounted provider's handlers. */
const sink = { finish: (_r: RecorderResult) => {}, fail: (_code: string, _id: string) => {} }
const recorder = new MicRecorder({ onFinish: (r) => sink.finish(r), onFailure: (code, id) => sink.fail(code, id) })
const DAY = 86_400_000

/**
 * Interview recordings in the Career Workspace. Lives above the router, so a
 * recording keeps going while you move around the app; it runs in this tab, so
 * closing or reloading the tab stops it (saved chunks can then be recovered).
 */
export function RecordingProvider({ children }: { children: ReactNode }) {
  const ivApi = useInterviews()
  const { interviews, transcripts, setTranscripts, updateInterview } = ivApi
  const [recordings, setRecordings] = usePersistentState(RECORDINGS_KEY, parseRecordings)
  const [settings, setSettingsState] = usePersistentState(RECORDING_SETTINGS_KEY, parseRecordingSettings)
  const [live, setLive] = useState<LiveRecording>({ ...IDLE, interviewId: '', purpose: 'real_interview', questionId: '' })
  const [lastStop, setLastStop] = useState<RecordingContextValue['lastStop']>(null)
  const [micPermission, setMicPermission] = useState<MicPermission>('unknown')
  const [transcription, setTranscription] = useState<TranscriptionStatus>(NOT_CONFIGURED)
  const [incomplete, setIncomplete] = useState<ChunkSession[]>([])
  const [progress, setProgress] = useState<RecordingContextValue['progress']>({})
  const support = useMemo(() => recordingSupport(), [])
  const owner = useRef({ interviewId: '', purpose: 'real_interview' as LiveRecording['purpose'], questionId: '' })
  const releaseLock = useRef<(() => void) | null>(null)
  const recRef = useRef(recordings)
  useEffect(() => {
    recRef.current = recordings
  }, [recordings])

  const update = useCallback((id: string, patch: Partial<InterviewRecording>) => setRecordings((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: Date.now() } : r))), [setRecordings])
  const setSettings = useCallback((fn: (s: typeof settings) => typeof settings) => setSettingsState((s) => fn(s)), [setSettingsState])

  /** Chunk sessions on disk that no tab is recording right now. */
  const refreshIncomplete = useCallback(async () => {
    try {
      const sessions = await mediaStore.sessions()
      const held = new Set(((await navigator.locks?.query())?.held ?? []).map((l) => l.name))
      setIncomplete(sessions.filter((s) => !held.has(LOCK + s.id)))
    } catch {
      setIncomplete([])
    }
  }, [])

  const finish = useCallback(
    (r: RecorderResult) => {
      releaseLock.current?.()
      releaseLock.current = null
      update(r.recordingId, { status: 'stopped', mimeType: r.mimeType, fileSize: r.blob.size, durationSeconds: r.durationSeconds, stoppedAt: r.stoppedAt, localAssetRef: r.recordingId, error: r.reason === 'user' ? '' : r.reason === 'recorder_error' ? 'recorder_error' : r.reason })
      if (r.reason !== 'user') setLastStop({ recordingId: r.recordingId, reason: r.reason })
    },
    [update],
  )
  const fail = useCallback(
    (code: string, id: string) => {
      releaseLock.current?.()
      releaseLock.current = null
      update(id, { status: 'failed', error: code })
      setLastStop({ recordingId: id, reason: (code === 'storage_full' || code === 'device_lost' ? code : 'recorder_error') as StopReason })
      void refreshIncomplete()
    },
    [update, refreshIncomplete],
  )
  useEffect(() => {
    sink.finish = finish
    sink.fail = fail
  }, [finish, fail])

  useEffect(() => recorder.subscribe((s) => setLive({ ...s, ...owner.current })), [])

  // Microphone permission, as the browser reports it (asked only on Start Recording).
  useEffect(() => {
    let status: PermissionStatus | null = null
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((s) => {
        status = s
        setMicPermission(s.state as MicPermission)
        s.onchange = () => setMicPermission(s.state as MicPermission)
      })
      .catch(() => setMicPermission('unknown'))
    return () => {
      if (status) status.onchange = null
    }
  }, [])

  const refreshTranscription = useCallback(() => void transcriptionProvider().status().then(setTranscription), [])
  useEffect(refreshTranscription, [refreshTranscription])

  // Leaving the page stops an in-tab recording: ask first.
  useEffect(() => {
    if (live.status !== 'recording' && live.status !== 'paused') return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [live.status])

  // Cleanup: orphaned media, recordings of deleted interviews, expired temporary retention, stray chunks.
  const cleaned = useRef(false)
  useEffect(() => {
    const ids = new Set(interviews.map((i) => i.id))
    const gone = recordings.filter((r) => r.interviewId && !ids.has(r.interviewId))
    const expired = recordings.filter((r) => r.localAssetRef && r.deleteAfter && r.deleteAfter < Date.now())
    // Transcript deleted elsewhere (Transcript section): drop the link; a media-less line has nothing left to show.
    const trIds = new Set(transcripts.map((t) => t.id))
    const dangling = recordings.filter((r) => r.transcriptId && !trIds.has(r.transcriptId))
    if (gone.length || expired.length || dangling.length) {
      for (const r of [...gone, ...expired]) void mediaStore.purge(r.id).catch(() => {})
      setRecordings((prev) =>
        prev
          .filter((r) => !gone.some((g) => g.id === r.id) && !(dangling.some((d) => d.id === r.id) && !r.localAssetRef))
          .map((r) => (expired.some((e) => e.id === r.id) ? { ...r, localAssetRef: '', deleteAfter: 0, updatedAt: Date.now() } : r))
          .map((r) => (dangling.some((d) => d.id === r.id) ? { ...r, transcriptId: '', transcriptionStatus: 'none' as const, status: 'stopped' as const, deleteAfter: 0, updatedAt: Date.now() } : r)),
      )
    }
    if (cleaned.current) return
    cleaned.current = true
    void (async () => {
      try {
        const known = new Set(recRef.current.map((r) => r.id))
        const sessions = new Set((await mediaStore.sessions()).map((s) => s.id))
        for (const id of await mediaStore.blobIds()) if (!known.has(id)) await mediaStore.deleteBlob(id)
        for (const id of await mediaStore.chunkRecordingIds()) if (!sessions.has(id)) await mediaStore.deleteChunks(id)
        // A recording left "recording" with nothing on disk cannot be recovered.
        setRecordings((prev) => prev.map((r) => ((r.status === 'recording' || r.status === 'paused') && !sessions.has(r.id) ? { ...r, status: 'failed', error: 'recorder_error', updatedAt: Date.now() } : r)))
      } catch {
        // IndexedDB unavailable: nothing to clean.
      }
      await refreshIncomplete()
    })()
  }, [interviews, transcripts, recordings, setRecordings, refreshIncomplete])

  const start = useCallback<RecordingContextValue['start']>(
    async (x) => {
      const id = crypto.randomUUID()
      owner.current = { interviewId: x.interviewId, purpose: x.purpose, questionId: x.questionId ?? '' }
      await recorder.start({ recordingId: id, meta: { interviewId: x.interviewId, purpose: x.purpose, questionId: x.questionId ?? '' } })
      // Hold a lock while recording, so another tab never mistakes this one for an interrupted recording.
      navigator.locks?.request(LOCK + id, () => new Promise<void>((resolve) => (releaseLock.current = resolve))).catch(() => {})
      const now = Date.now()
      setRecordings((prev) => [
        ...prev,
        {
          id,
          interviewId: x.interviewId,
          purpose: x.purpose,
          questionId: x.questionId ?? '',
          sourceType: 'microphone',
          status: 'recording',
          mimeType: recorder.current.mimeType,
          fileName: '',
          fileSize: 0,
          durationSeconds: 0,
          startedAt: now,
          stoppedAt: 0,
          localAssetRef: '',
          transcriptionStatus: 'none',
          transcriptId: '',
          provider: '',
          error: '',
          languageHint: x.languageHint ?? settings.languageHint,
          notes: x.notes ?? '',
          origin: 'app',
          deleteAfter: 0,
          createdAt: now,
          updatedAt: now,
        },
      ])
      setLastStop(null)
      return id
    },
    [setRecordings, settings.languageHint],
  )

  const pause = useCallback(() => {
    recorder.pause()
    if (recorder.current.recordingId) update(recorder.current.recordingId, { status: 'paused' })
  }, [update])
  const resume = useCallback(() => {
    recorder.resume()
    if (recorder.current.recordingId) update(recorder.current.recordingId, { status: 'recording' })
  }, [update])
  const stop = useCallback(() => recorder.stop(), [])

  const upload = useCallback<RecordingContextValue['upload']>(
    async (interviewId, file, opts) => {
      const check = checkMediaFile(file, settings.maxStorageMB * 1048576)
      if (!check.ok) throw new CodedError(check.error)
      const id = crypto.randomUUID()
      try {
        await mediaStore.putBlob(id, file)
      } catch (e) {
        throw new CodedError((e as { name?: string })?.name === 'QuotaExceededError' ? 'storage_full' : 'recorder_error')
      }
      const duration = await mediaDuration(file)
      const now = Date.now()
      setRecordings((prev) => [
        ...prev,
        {
          id,
          interviewId,
          purpose: opts?.purpose ?? 'real_interview',
          questionId: '',
          sourceType: 'uploaded_file',
          status: 'stopped',
          mimeType: check.mimeType,
          fileName: file.name,
          fileSize: file.size,
          durationSeconds: duration,
          startedAt: file.lastModified || now,
          stoppedAt: file.lastModified || now,
          localAssetRef: id,
          transcriptionStatus: 'none',
          transcriptId: '',
          provider: '',
          error: '',
          languageHint: opts?.languageHint ?? settings.languageHint,
          notes: opts?.notes ?? '',
          origin: 'app',
          deleteAfter: 0,
          createdAt: now,
          updatedAt: now,
        },
      ])
      return id
    },
    [settings.maxStorageMB, settings.languageHint, setRecordings],
  )

  const importExternal = useCallback<RecordingContextValue['importExternal']>(
    async (meta, blob) => {
      if (recRef.current.some((r) => r.id === meta.id)) return
      await mediaStore.putBlob(meta.id, blob)
      const rec: InterviewRecording = { ...meta, localAssetRef: meta.id, fileSize: blob.size, origin: 'extension', status: 'stopped', updatedAt: Date.now() }
      recRef.current = [...recRef.current, rec]
      setRecordings((prev) => (prev.some((r) => r.id === meta.id) ? prev : [...prev, rec]))
    },
    [setRecordings],
  )

  const mediaUrl = useCallback(async (id: string) => {
    const blob = await mediaStore.getBlob(id).catch(() => undefined)
    return blob ? URL.createObjectURL(blob) : null
  }, [])

  const fileNameFor = useCallback(
    (r: InterviewRecording) => {
      const iv = interviews.find((i) => i.id === r.interviewId)
      const d = new Date(r.startedAt || r.createdAt)
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      return recordingFileName(iv ? [iv.company, iv.role, iv.round, r.purpose === 'practice' ? 'Practice' : ''] : [r.fileName.replace(/\.[^.]+$/, '')], date, extForMime(r.mimeType))
    },
    [interviews],
  )

  const download = useCallback(
    async (id: string) => {
      const r = recRef.current.find((x) => x.id === id)
      const blob = r?.localAssetRef ? await mediaStore.getBlob(r.localAssetRef) : undefined
      if (!r || !blob) throw new CodedError('media_missing')
      const url = URL.createObjectURL(blob)
      const a = Object.assign(document.createElement('a'), { href: url, download: fileNameFor(r) })
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    },
    [fileNameFor],
  )

  const deleteRecording = useCallback<RecordingContextValue['deleteRecording']>(
    async (id, opts) => {
      const r = recRef.current.find((x) => x.id === id)
      if (!r) return
      await mediaStore.purge(id).catch(() => {})
      // Default keeps the transcript; it goes only when explicitly chosen.
      if (opts.transcript && r.transcriptId) {
        ivApi.deleteTranscript(r.transcriptId, { review: false, questions: false })
      }
      // A kept transcript keeps a short history line ("Recording deleted, transcript kept").
      const keepLine = !opts.transcript && !!r.transcriptId && r.purpose === 'real_interview'
      setRecordings((prev) => (keepLine ? prev.map((x) => (x.id === id ? { ...x, localAssetRef: '', deleteAfter: 0, updatedAt: Date.now() } : x)) : prev.filter((x) => x.id !== id)))
    },
    [ivApi, setRecordings],
  )

  const keepRecording = useCallback((id: string) => update(id, { deleteAfter: 0 }), [update])

  const transcribe = useCallback<RecordingContextValue['transcribe']>(
    async (id, opts) => {
      const r = recRef.current.find((x) => x.id === id)
      if (!r) throw new CodedError('media_missing')
      const blob = r.localAssetRef ? await mediaStore.getBlob(r.localAssetRef) : undefined
      if (!blob) throw new CodedError('media_missing')
      const status = await transcriptionProvider().status()
      setTranscription(status)
      if (!status.configured) throw new CodedError('transcription_unavailable')
      if (status.capabilities.maxBytes && blob.size > status.capabilities.maxBytes) throw new CodedError('file_too_large')
      update(id, { status: 'processing', transcriptionStatus: 'queued', error: '', provider: status.provider })
      setProgress((p) => ({ ...p, [id]: { stage: 'queued' } }))
      try {
        const result = await transcribeInterview({
          recordingId: id,
          blob,
          fileName: fileNameFor(r),
          languageHint: r.languageHint,
          speakerDiarization: settings.speakerSeparation && status.capabilities.speakerDiarization && r.sourceType !== 'microphone',
          onStage: (stage, value) => {
            setProgress((p) => ({ ...p, [id]: { stage, progress: value } }))
            update(id, { transcriptionStatus: stage })
          },
        })
        const deleteAfter = settings.keepAfterTranscription ? 0 : Date.now() + settings.retentionDays * DAY
        if (r.purpose === 'practice') {
          update(id, { status: 'ready', transcriptionStatus: 'completed', deleteAfter })
          return result.rawText
        }
        const iv = interviews.find((i) => i.id === r.interviewId)
        if (!iv) throw new CodedError('not_found')
        // One transcript per interview: update the one from this recording (retry), or replace
        // the existing one only when the user said so. Never a duplicate record.
        const existing = transcripts.find((t) => t.id === r.transcriptId) ?? transcripts.find((t) => t.id === iv.transcriptId)
        if (existing && existing.recordingId !== id && !opts?.replaceTranscript) throw new CodedError('bad_result', 'transcript_exists')
        const lang = result.language.startsWith('zh') ? 'zh' : result.language.startsWith('en') ? 'en' : iv.language === 'mixed' || r.languageHint === 'mixed' ? 'mixed' : detectLang(result.rawText)
        const tr = transcriptFromProvider({
          id: existing?.id ?? crypto.randomUUID(),
          interviewId: iv.id,
          recordingId: id,
          fileName: fileNameFor(r),
          captureSource: r.sourceType,
          provider: `${status.provider}${status.label ? ` (${status.label})` : ''}`,
          language: lang,
          rawText: result.rawText,
          segments: result.segments,
        })
        setTranscripts((prev) => (existing ? prev.map((t) => (t.id === existing.id ? { ...tr, createdAt: existing.createdAt } : t)) : [...prev, tr]))
        updateInterview(iv.id, { transcriptId: tr.id, status: iv.status === 'reviewed' ? 'reviewed' : 'completed', completedAt: iv.completedAt || Date.now() })
        update(id, { status: 'ready', transcriptionStatus: 'completed', transcriptId: tr.id, deleteAfter })
        return result.rawText
      } catch (e) {
        const transcriptExists = e instanceof CodedError && e.message === 'transcript_exists'
        // The media stays; Retry needs no new recording.
        update(id, transcriptExists ? { status: 'stopped', transcriptionStatus: 'none' } : { status: 'failed', transcriptionStatus: 'failed', error: e instanceof CodedError ? e.code : 'transcription_failed' })
        throw e
      } finally {
        setProgress((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== id)))
      }
    },
    [update, fileNameFor, settings.speakerSeparation, settings.keepAfterTranscription, settings.retentionDays, interviews, transcripts, setTranscripts, updateInterview],
  )

  const recover = useCallback(
    async (id: string) => {
      const session = incomplete.find((s) => s.id === id)
      const result = await recoverSession(id)
      if (!result) {
        await mediaStore.purge(id)
      } else if (recRef.current.some((r) => r.id === id)) {
        update(id, { status: 'stopped', mimeType: result.mimeType, fileSize: result.blob.size, durationSeconds: result.durationSeconds, stoppedAt: result.stoppedAt, localAssetRef: id, error: 'recovered' })
      } else {
        // Metadata was lost too: re-create it from the chunk session.
        const now = Date.now()
        const m = session?.meta ?? {}
        setRecordings((prev) => [
          ...prev,
          { ...parseRecordings([{ id }])[0], interviewId: m.interviewId ?? '', purpose: m.purpose === 'practice' ? 'practice' : 'real_interview', questionId: m.questionId ?? '', sourceType: 'microphone', mimeType: result.mimeType, fileSize: result.blob.size, durationSeconds: result.durationSeconds, startedAt: result.startedAt, stoppedAt: result.stoppedAt, localAssetRef: id, error: 'recovered', createdAt: now, updatedAt: now },
        ])
      }
      await refreshIncomplete()
    },
    [incomplete, update, setRecordings, refreshIncomplete],
  )

  const discard = useCallback(
    async (id: string) => {
      await mediaStore.purge(id)
      setRecordings((prev) => prev.filter((r) => r.id !== id || r.status !== 'failed'))
      await refreshIncomplete()
    },
    [setRecordings, refreshIncomplete],
  )

  const value = useMemo<RecordingContextValue>(
    () => ({
      recordings,
      settings,
      setSettings,
      live,
      lastStop,
      clearLastStop: () => setLastStop(null),
      support,
      micPermission,
      transcription,
      refreshTranscription,
      incomplete,
      progress,
      start,
      pause,
      resume,
      stop,
      upload,
      importExternal,
      mediaUrl,
      download,
      deleteRecording,
      keepRecording,
      update,
      transcribe,
      recover,
      discard,
      fileNameFor,
    }),
    [recordings, settings, setSettings, live, lastStop, support, micPermission, transcription, refreshTranscription, incomplete, progress, start, pause, resume, stop, upload, importExternal, mediaUrl, download, deleteRecording, keepRecording, update, transcribe, recover, discard, fileNameFor],
  )
  return <RecordingContext.Provider value={value}>{children}</RecordingContext.Provider>
}

/** Duration from the browser's media parser (0 when it cannot tell, e.g. some MP3s before metadata). */
function mediaDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio')
    const done = (v: number) => {
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(v) && v > 0 ? Math.round(v) : 0)
    }
    el.preload = 'metadata'
    el.onloadedmetadata = () => done(el.duration)
    el.onerror = () => done(0)
    setTimeout(() => done(0), 4000)
    el.src = url
  })
}
