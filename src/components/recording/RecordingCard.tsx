import { useEffect, useRef, useState } from 'react'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { cn } from '../../lib/format'
import { CodedError } from '../../lib/errors'
import { useElapsed, useRecording } from '../../recording/context'
import { QUOTA_WARN_BYTES, storageEstimate } from '../../shared/media/mediaStore'
import { fmtBytes, fmtClock, LANGUAGE_HINTS, MEDIA_ACCEPT, type InterviewRecording, type LanguageHint } from '../../shared/media/recording'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Card, ErrorText, LinkButton } from '../interview/ui'
import type { WorkspaceCtx } from '../interview/types'
import { RecorderErrorNote } from './RecorderErrorNote'
import { useStartRecording } from './useStartRecording'

interface Props {
  ctx: WorkspaceCtx
  onPasteTranscript: () => void
  onUploadTranscript: () => void
  onOpenTranscript: () => void
}

/** Recording → transcript for one interview. Minimal while recording: indicator, timer, pause, stop. */
export function RecordingCard({ ctx, onPasteTranscript, onUploadTranscript, onOpenTranscript }: Props) {
  const { t } = useI18n()
  const rec = useRecording()
  const { iv } = ctx
  const { request, consent, error: startError, clearError, retry } = useStartRecording()
  const [language, setLanguage] = useState<LanguageHint>(rec.settings.languageHint)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [lowSpace, setLowSpace] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const mine = rec.recordings.filter((r) => r.interviewId === iv.id).sort((a, b) => b.createdAt - a.createdAt)
  const recordingHere = rec.live.status !== 'idle' && rec.live.interviewId === iv.id && rec.live.purpose === 'real_interview'
  const recordingElsewhere = rec.live.status !== 'idle' && !recordingHere
  const incomplete = rec.incomplete.filter((s) => s.meta.interviewId === iv.id || !rec.recordings.some((r) => r.id === s.id))
  const stopNote = rec.lastStop && mine.some((r) => r.id === rec.lastStop!.recordingId) ? rec.lastStop : null

  // Warn early when the device is short of space for a long interview (not after it ends).
  useEffect(() => {
    void storageEstimate().then((e) => setLowSpace(e && e.available < QUOTA_WARN_BYTES ? e.available : null))
  }, [mine.length])

  const upload = async (file: File) => {
    setError('')
    try {
      await rec.upload(iv.id, file, { languageHint: language, notes: note.trim() })
      setNote('')
    } catch (e) {
      setError(errorText(e, t))
    }
  }

  return (
    <Card title={t('rec.title')} footer={t('rec.deviceOnly')}>
      {consent}
      <input
        ref={fileRef}
        type="file"
        accept={MEDIA_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void upload(f)
          e.target.value = ''
        }}
      />

      {incomplete.map((s) => (
        <div key={s.id} role="alert" className="mb-3 rounded-xl bg-[#fff8e6] px-3 py-2.5 text-[13px] text-ink">
          <p className="font-medium">{t('rec.incomplete')}</p>
          <p className="mt-0.5 text-[12.5px] text-ink-2">{t('rec.incompleteHint', { size: fmtBytes(s.bytes), when: new Date(s.startedAt).toLocaleString() })}</p>
          <div className="mt-1.5 flex gap-4">
            <LinkButton onClick={() => void rec.recover(s.id)}>{t('rec.recover')}</LinkButton>
            <LinkButton className="text-[#d70015]" onClick={() => void rec.discard(s.id)}>
              {t('rec.discard')}
            </LinkButton>
          </div>
        </div>
      ))}

      {stopNote && (
        <div role="alert" className="mb-3 rounded-xl bg-[#fff8e6] px-3 py-2.5 text-[13px] text-ink">
          {t(`rec.stopped.${stopNote.reason}` as MessageKey)}{' '}
          <LinkButton onClick={rec.clearLastStop}>{t('rec.dismiss')}</LinkButton>
        </div>
      )}

      {recordingHere ? (
        // The recording bar at the bottom of the screen is the one set of controls.
        <p className="rounded-xl bg-[#f5f5f7] px-3 py-3 text-[13px] text-ink-2">{t('rec.inBar')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px]">
            <dt className="text-ink-3">{t('rec.interview')}</dt>
            <dd className="min-w-0 break-words text-ink">{[iv.company, iv.role].filter(Boolean).join(' — ') || t('iv.untitled')}</dd>
            {iv.round && (
              <>
                <dt className="text-ink-3">{t('rec.round')}</dt>
                <dd className="min-w-0 break-words text-ink">{iv.round}</dd>
              </>
            )}
            <dt className="text-ink-3">{t('rec.capture')}</dt>
            <dd className="min-w-0 text-ink">
              {t('rec.src.microphone')}
              <span className="block text-[12px] leading-relaxed text-ink-3">{t('rec.micOnlyHint')}</span>
            </dd>
          </dl>
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <label className="flex items-center gap-2 text-ink-2">
              {t('rec.language')}
              <select value={language} onChange={(e) => setLanguage(e.target.value as LanguageHint)} className="rounded-lg bg-[#f5f5f7] px-2 py-1 text-[13px] text-ink focus:outline-none">
                {LANGUAGE_HINTS.map((l) => (
                  <option key={l} value={l}>
                    {t(`rec.lang.${l}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('rec.notePh')} aria-label={t('rec.note')} className="h-9 min-w-0 rounded-xl bg-[#f5f5f7] px-3 text-[13px] text-ink placeholder:text-ink-3/70 focus:outline-none" />
          {lowSpace != null && <p className="text-[12.5px] text-[#a2524b]">{t('rec.lowSpace', { size: fmtBytes(lowSpace) })}</p>}
          {!rec.support.supported && <p className="text-[12.5px] text-[#a2524b]">{t(`err.${rec.support.reason ?? 'unsupported'}` as MessageKey)}</p>}
          {recordingElsewhere && <p className="text-[12.5px] text-ink-2">{t('rec.busyElsewhere')}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              icon="mic"
              disabled={!rec.support.supported || recordingElsewhere}
              onClick={() => {
                clearError()
                request({ interviewId: iv.id, purpose: 'real_interview', languageHint: language, notes: note.trim() })
                setNote('')
              }}
            >
              {t('rec.start')}
            </Button>
            <Button icon="upload" onClick={() => fileRef.current?.click()}>
              {t('rec.upload')}
            </Button>
            <LinkButton onClick={onPasteTranscript}>{t('rec.pasteTranscript')}</LinkButton>
          </div>
          <p className="text-[12px] text-ink-3">{t('rec.formats', { mb: rec.settings.maxStorageMB })}</p>
          <RecorderErrorNote code={startError} onRetry={retry} />
          <ErrorText>{error}</ErrorText>
        </div>
      )}

      {iv.recording && (
        <p className="mt-3 text-[12.5px] text-ink-3">
          {t('rec.legacy', { name: iv.recording.name })} <LinkButton onClick={() => ctx.update({ recording: null })}>{t('tr.removeRecording')}</LinkButton>
        </p>
      )}

      {mine.length > 0 && (
        <div className="mt-4 flex flex-col divide-y divide-black/[0.05] border-t border-black/[0.05]">
          <p className="pt-3 pb-1 text-[12px] font-medium tracking-wide text-ink-3 uppercase">{t('rec.history')}</p>
          {mine.map((r) => (
            <RecordingRow key={r.id} r={r} ctx={ctx} onUploadTranscript={onUploadTranscript} onPasteTranscript={onPasteTranscript} onOpenTranscript={onOpenTranscript} />
          ))}
        </div>
      )}
    </Card>
  )
}

/** Only what a live interview needs: indicator, timer, pause/resume, stop. */
export function LiveControls({ label, compact }: { label: string; compact?: boolean }) {
  const { t } = useI18n()
  const rec = useRecording()
  const secs = useElapsed(rec.live)
  const paused = rec.live.status === 'paused'
  const busy = rec.live.status === 'starting' || rec.live.status === 'stopping'
  return (
    <div className={cn('flex flex-wrap items-center gap-3', compact ? '' : 'rounded-xl bg-[#f5f5f7] px-3 py-3')}>
      <span role="status" aria-live="polite" className="flex min-w-0 flex-1 items-center gap-2 text-[13.5px] text-ink">
        <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', paused ? 'bg-ink-3' : 'animate-pulse bg-[#d70015]')} />
        <span className="font-semibold">{rec.live.status === 'starting' ? t('rec.starting') : rec.live.status === 'stopping' ? t('rec.saving') : paused ? t('rec.paused') : t('rec.recording')}</span>
        <span className="tabular-nums" aria-label={t('rec.elapsed', { time: fmtClock(secs) })}>
          {fmtClock(secs)}
        </span>
        {!compact && <span className="min-w-0 truncate text-ink-3">· {t('rec.src.microphone')}</span>}
        {label && <span className="min-w-0 truncate text-ink-3">· {label}</span>}
      </span>
      {paused ? (
        <Button className="h-8 px-3" disabled={busy} onClick={rec.resume} aria-label={t('rec.resumeLabel')}>
          {t('rec.resume')}
        </Button>
      ) : (
        <Button className="h-8 px-3" disabled={busy} onClick={rec.pause} aria-label={t('rec.pauseLabel')}>
          {t('rec.pause')}
        </Button>
      )}
      <Button variant="primary" className="h-8 px-3" disabled={busy} onClick={rec.stop} aria-label={t('rec.stopLabel')}>
        {t('rec.stop')}
      </Button>
    </div>
  )
}

function statusText(r: InterviewRecording, t: ReturnType<typeof useI18n>['t']): string {
  if (r.status === 'recording' || r.status === 'paused') return t('rec.st.recording')
  if (r.transcriptionStatus === 'queued' || r.transcriptionStatus === 'uploading' || r.transcriptionStatus === 'processing') return t(`rec.tst.${r.transcriptionStatus}` as MessageKey)
  if (r.transcriptionStatus === 'completed') return r.purpose === 'practice' ? t('rec.st.practiceDone') : t('rec.st.ready')
  if (r.transcriptionStatus === 'failed') return t('rec.st.trFailed')
  if (r.status === 'failed') return t('rec.st.failed')
  if (!r.localAssetRef) return t('rec.st.mediaDeleted')
  return t('rec.st.saved')
}

function RecordingRow({ r, ctx, onUploadTranscript, onPasteTranscript, onOpenTranscript }: { r: InterviewRecording; ctx: WorkspaceCtx; onUploadTranscript: () => void; onPasteTranscript: () => void; onOpenTranscript: () => void }) {
  const { t, locale } = useI18n()
  const rec = useRecording()
  const ivApi = useInterviews()
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [withTranscript, setWithTranscript] = useState(false)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [editNote, setEditNote] = useState<string | null>(null)
  const p = rec.progress[r.id]
  const busy = !!p || r.status === 'processing'
  const tr = r.transcriptId ? ivApi.transcripts.find((x) => x.id === r.transcriptId) : undefined
  const hasMedia = !!r.localAssetRef
  const tooBig = rec.transcription.configured && rec.transcription.capabilities.maxBytes > 0 && r.fileSize > rec.transcription.capabilities.maxBytes
  const live = r.status === 'recording' || r.status === 'paused'
  const otherTranscript = !!ctx.iv.transcriptId && ctx.iv.transcriptId !== r.transcriptId

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])

  const run = async (fn: () => Promise<unknown>) => {
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof CodedError && e.message === 'transcript_exists' ? t('rec.replaceAsk') : errorText(e, t))
    }
  }
  const transcribe = (replace = false) => run(() => rec.transcribe(r.id, { replaceTranscript: replace }))

  return (
    <div className="min-w-0 py-3" data-recording-id={r.id}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13.5px]">
        <span className="font-medium text-ink">{new Date(r.startedAt || r.createdAt).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}</span>
        {r.durationSeconds > 0 && <span className="text-ink tabular-nums">· {fmtClock(r.durationSeconds)}</span>}
        <span className="text-ink-3">· {r.purpose === 'practice' ? t('rec.practice') : t(`rec.src.${r.sourceType}` as MessageKey)}</span>
        {r.origin === 'extension' && <span className="text-ink-3">· {t('rec.fromExtension')}</span>}
        {r.fileSize > 0 && <span className="text-ink-3">· {fmtBytes(r.fileSize)}</span>}
      </div>
      <p className={cn('mt-0.5 text-[12.5px]', r.transcriptionStatus === 'failed' || r.status === 'failed' ? 'text-[#a2524b]' : 'text-ink-2')} aria-live="polite">
        {statusText(r, t)}
        {p?.stage === 'uploading' && p.progress != null && ` ${Math.round(p.progress * 100)}%`}
        {r.error && r.error !== 'recovered' && (r.status === 'failed' || r.transcriptionStatus === 'failed' || r.error === 'device_lost' || r.error === 'storage_full') && ` — ${t(`err.${r.error}` as MessageKey)}`}
        {r.error === 'recovered' && ` · ${t('rec.recovered')}`}
      </p>
      {r.sourceType === 'microphone' && r.purpose === 'real_interview' && <p className="mt-0.5 text-[12px] text-ink-3">{t('rec.micOnlyShort')}</p>}
      {r.notes && editNote === null && <p className="mt-0.5 text-[12.5px] break-words text-ink-2">{r.notes}</p>}
      {r.deleteAfter > 0 && hasMedia && (
        <p className="mt-0.5 text-[12px] text-ink-3">
          {t('rec.tempRetention', { date: new Date(r.deleteAfter).toLocaleDateString(locale, { dateStyle: 'medium' }) })}
        </p>
      )}

      {url && (r.mimeType.startsWith('video') ? <video src={url} controls className="mt-2 w-full max-w-md rounded-xl" /> : <audio src={url} controls className="mt-2 w-full max-w-md" />)}

      {/* Transcript ready: hand off to the existing transcript editor and review. */}
      {r.purpose === 'real_interview' && r.transcriptionStatus === 'completed' && tr && (
        <div className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2.5">
          <p className="text-[13px] font-medium text-ink">{t('rec.transcriptReady')}</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            <LinkButton onClick={onOpenTranscript}>{t('rec.openTranscript')}</LinkButton>
            <LinkButton onClick={onOpenTranscript}>{t('rec.reviewSpeakers')}</LinkButton>
            <LinkButton onClick={() => ctx.goto('review')}>{t('rec.startReview')}</LinkButton>
          </div>
          {hasMedia && r.deleteAfter > 0 && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-black/[0.06] pt-2">
              <LinkButton onClick={() => rec.keepRecording(r.id)}>{t('rec.keep')}</LinkButton>
              <LinkButton onClick={() => void run(() => rec.deleteRecording(r.id, { transcript: false }))}>{t('rec.deleteKeepTranscript')}</LinkButton>
            </div>
          )}
        </div>
      )}

      {/* No provider: the recording is still useful. */}
      {!live && hasMedia && !rec.transcription.configured && r.transcriptionStatus !== 'completed' && r.purpose === 'real_interview' && (
        <div className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-[13px]">
          <p className="text-ink">{t('rec.savedNoProvider')}</p>
          <p className="text-[12.5px] text-ink-3">{t('rec.noProvider')}</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            <LinkButton onClick={onUploadTranscript}>{t('rec.uploadTranscript')}</LinkButton>
            <LinkButton onClick={onPasteTranscript}>{t('rec.pasteTranscript')}</LinkButton>
          </div>
        </div>
      )}
      {tooBig && hasMedia && r.transcriptionStatus !== 'completed' && <p className="mt-1 text-[12.5px] text-[#a2524b]">{t('err.file_too_large')}</p>}

      {confirmReplace && (
        <div className="mt-2 rounded-xl bg-[#fff8e6] px-3 py-2.5 text-[13px]">
          <p className="text-ink">{t('rec.replaceAsk')}</p>
          <div className="mt-1.5 flex gap-3">
            <Button
              className="h-8 px-3"
              variant="primary"
              onClick={() => {
                setConfirmReplace(false)
                void transcribe(true)
              }}
            >
              {t('rec.replace')}
            </Button>
            <Button className="h-8 px-3" onClick={() => setConfirmReplace(false)}>
              {t('modal.cancel')}
            </Button>
          </div>
        </div>
      )}

      {editNote !== null && (
        <div className="mt-2 flex gap-2">
          <input value={editNote} onChange={(e) => setEditNote(e.target.value)} aria-label={t('rec.note')} placeholder={t('rec.notePh')} className="h-8 min-w-0 flex-1 rounded-lg bg-[#f5f5f7] px-2 text-[13px] focus:outline-none" />
          <Button
            className="h-8 px-3"
            onClick={() => {
              rec.update(r.id, { notes: editNote.trim() })
              setEditNote(null)
            }}
          >
            {t('modal.done')}
          </Button>
        </div>
      )}

      {!live && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {hasMedia && rec.transcription.configured && r.transcriptionStatus !== 'completed' && (
            <Button
              className="h-8 px-3"
              variant="primary"
              loading={busy}
              disabled={tooBig}
              onClick={() => (r.purpose === 'real_interview' && otherTranscript ? setConfirmReplace(true) : void transcribe())}
            >
              {r.transcriptionStatus === 'failed' ? t('rec.retry') : t('rec.transcribe')}
            </Button>
          )}
          {hasMedia && !rec.transcription.configured && r.transcriptionStatus !== 'completed' && (
            <span className="text-[12px] text-ink-3" title={t('rec.setupHint')}>
              {t('rec.setup')}
            </span>
          )}
          {hasMedia && (
            <LinkButton
              onClick={() =>
                void run(async () => {
                  if (url) return setUrl(null)
                  const u = await rec.mediaUrl(r.id)
                  if (!u) throw new CodedError('media_missing')
                  setUrl(u)
                })
              }
            >
              {url ? t('rec.hide') : t('rec.play')}
            </LinkButton>
          )}
          {hasMedia && <LinkButton onClick={() => void run(() => rec.download(r.id))}>{t('rec.download')}</LinkButton>}
          <LinkButton onClick={() => setEditNote(r.notes)}>{r.notes ? t('rec.editNote') : t('rec.addNote')}</LinkButton>
          <LinkButton className="text-[#d70015]" onClick={() => setConfirmDelete(true)}>
            {t('rec.delete')}
          </LinkButton>
        </div>
      )}

      {confirmDelete && (
        <div className="mt-2 rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-[13px]" role="group" aria-label={t('rec.delete')}>
          <p className="text-ink">{t('rec.deleteAsk')}</p>
          {tr && (
            <fieldset className="mt-1.5 flex flex-col gap-1">
              <label className="flex items-center gap-2 text-ink">
                <input type="radio" name={`del-${r.id}`} checked={!withTranscript} onChange={() => setWithTranscript(false)} className="accent-[#1d1d1f]" />
                {t('rec.deleteOnly')}
              </label>
              <label className="flex items-center gap-2 text-ink">
                <input type="radio" name={`del-${r.id}`} checked={withTranscript} onChange={() => setWithTranscript(true)} className="accent-[#1d1d1f]" />
                {t('rec.deleteBoth')}
              </label>
            </fieldset>
          )}
          <div className="mt-2 flex gap-3">
            <Button className="h-8 px-3" variant="danger" onClick={() => void run(() => rec.deleteRecording(r.id, { transcript: !!tr && withTranscript }))}>
              {t('rec.deleteConfirm')}
            </Button>
            <Button className="h-8 px-3" onClick={() => setConfirmDelete(false)}>
              {t('modal.cancel')}
            </Button>
          </div>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

/** One line for the workspace header: recording / transcript state. */
export function RecordingStatusLine({ interviewId }: { interviewId: string }) {
  const { t } = useI18n()
  const rec = useRecording()
  const secs = useElapsed(rec.live)
  if (rec.live.status !== 'idle' && rec.live.interviewId === interviewId && rec.live.purpose === 'real_interview')
    return (
      <span className="inline-flex items-center gap-1.5 text-ink">
        <Icon name="mic" className="size-3.5" /> {t('rec.recording')} <span className="tabular-nums">{fmtClock(secs)}</span>
      </span>
    )
  const r = rec.recordings.filter((x) => x.interviewId === interviewId && x.purpose === 'real_interview').sort((a, b) => b.createdAt - a.createdAt)[0]
  if (!r || r.transcriptionStatus === 'none') return null
  const k = r.transcriptionStatus === 'completed' ? 'rec.line.ready' : r.transcriptionStatus === 'failed' ? 'rec.line.failed' : 'rec.line.processing'
  return <span>{t(k)}</span>
}
