import { useEffect, useState } from 'react'
import type { AutofillInterview } from '../../../src/shared/autofill'
import { mediaStore, type ChunkSession } from '../../../src/shared/media/mediaStore'
import { recoverSession } from '../../../src/shared/media/recorder'
import { extForMime, fmtBytes, fmtClock, LANGUAGE_HINTS, matchMeeting, meetingHost, recordingFileName, type LanguageHint } from '../../../src/shared/media/recording'
import type { ExtState, ExtStore } from '../panel/api'
import { Btn, Card, Link } from '../panel/Panel'
import { ensureMicAccess, openMicSettings, type RecorderClient } from './chromeCompanion'
import { hasKey, type CompanionKey, type CompanionT } from './i18n'
import type { CompanionRecording, CompanionState, CompanionStore, InterviewLabel } from './state'

const cn = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const label = (i: AutofillInterview): InterviewLabel => ({ company: i.company, role: i.role, round: i.round })

interface Props {
  t: CompanionT
  st: ExtState
  cs: CompanionState
  store: ExtStore
  companion: CompanionStore
  rec: RecorderClient
  tabUrl: string
}

/**
 * Interview Companion: a capture tool, never a live copilot. Before: choose the
 * interview and press Start. During: indicator, timer, pause, stop — nothing else.
 * After: the recording goes to the interview in the Career Workspace.
 */
export function Companion({ t, st, cs, store, companion, rec, tabUrl }: Props) {
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [consent, setConsent] = useState(false)
  const [creating, setCreating] = useState<{ company: string; role: string; round: string; date: string } | null>(null)
  const [incomplete, setIncomplete] = useState<ChunkSession[]>([])
  const [staleId, setStaleId] = useState('')
  const [doneId, setDoneId] = useState('')
  const [transcriptionReady, setTranscriptionReady] = useState<boolean | null>(null)
  const appUrl = st.settings.appUrl

  const synced = st.profile?.interviews ?? []
  const interviews = [...synced, ...cs.drafts.filter((d) => !synced.some((s) => s.id === d.id))]
  const upcoming = interviews.filter((i) => i.status !== 'cancelled' && (!i.date || i.date >= yesterday()))
  const host = meetingHost(tabUrl)
  const matches = host ? matchMeeting(tabUrl, upcoming) : []
  const selected = interviews.find((i) => i.id === cs.selectedInterviewId)
  const active = cs.active
  const stale = !!staleId && (!active || active.recordingId === staleId)

  // Reopened panel: is the recorder still really running? Never pretend it is.
  // Keyed on the id only, so it runs when a recording appears, not on every state tick.
  const activeId = active?.recordingId ?? ''
  useEffect(() => {
    if (!activeId) return
    void rec.status().then((s) => {
      if (!s || s.status === 'idle') {
        setStaleId(activeId)
        void companion.update((x) => ({ ...x, active: x.active?.recordingId === activeId ? null : x.active }))
      }
    })
  }, [activeId, rec, companion])

  // Interrupted recordings: chunk sessions on disk with no running recorder.
  useEffect(() => {
    void mediaStore
      .sessions()
      .then((all) => setIncomplete(all.filter((s) => s.id !== active?.recordingId)))
      .catch(() => setIncomplete([]))
  }, [active?.recordingId, cs.recordings.length, stale])

  // A finished recording opens the post-recording view.
  const [prevActive, setPrevActive] = useState(active?.recordingId ?? '')
  if ((active?.recordingId ?? '') !== prevActive) {
    if (prevActive && !active) setDoneId(prevActive)
    setPrevActive(active?.recordingId ?? '')
  }

  useEffect(() => {
    void fetch(`${appUrl}/api/transcription/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setTranscriptionReady(d ? d.configured === true : null))
      .catch(() => setTranscriptionReady(null))
  }, [appUrl])

  const select = (id: string) => void companion.update((x) => ({ ...x, selectedInterviewId: id }))
  const setLang = (l: LanguageHint) => void companion.update((x) => ({ ...x, languageHint: l }))

  const start = async (consented = false) => {
    if (!selected) return setError('needInterview')
    if (!cs.consentAt && !consented) return setConsent(true)
    setError('')
    setNotice('')
    // The microphone is asked for only now, from this click.
    const access = await ensureMicAccess()
    if (access === 'denied') return setError('permission_denied')
    if (access === 'needs_tab') return setNotice(t('grantTab'))
    const r = await rec.start({ ns: 'ym-rec', to: 'bg', type: 'start', recordingId: crypto.randomUUID(), interviewId: selected.id, label: label(selected), languageHint: cs.languageHint, notes: '' })
    if (!r.ok) setError(r.error)
  }

  const openApp = (iv?: string, section = 'transcript') => void chrome.tabs.create({ url: iv ? `${appUrl}/#interview/${encodeURIComponent(iv)}?s=${section}` : appUrl })

  if (active && !stale) return <Live t={t} cs={cs} rec={rec} />

  const done = doneId ? cs.recordings.find((r) => r.id === doneId) : undefined

  return (
    <>
      {consent && (
        <Card>
          <p className="text-[14px] font-semibold text-ink">{t('consent.title')}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{t('consent.body')}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{t('consent.only')}</p>
          <div className="mt-2.5 flex gap-2">
            <Btn
              primary
              onClick={() => {
                setConsent(false)
                void companion.update((x) => ({ ...x, consentAt: Date.now() })).then(() => start(true))
              }}
            >
              {t('consent.continue')}
            </Btn>
            <Btn onClick={() => setConsent(false)}>{t('cancel')}</Btn>
          </div>
        </Card>
      )}

      {stale && (
        <Card>
          <p role="alert" className="text-[12.5px] text-ink">
            {t('stoppedUnexpectedly')}
          </p>
          <Link className="mt-1" onClick={() => setStaleId('')}>
            OK
          </Link>
        </Card>
      )}
      {cs.lastStop && (
        <Card>
          <p role="alert" className="text-[12.5px] text-ink">
            {hasKey(`stopped.${cs.lastStop.reason}`) ? t(`stopped.${cs.lastStop.reason}` as CompanionKey) : hasKey(`err.${cs.lastStop.reason}`) ? t(`err.${cs.lastStop.reason}` as CompanionKey) : t('stopped.recorder_error')}
          </p>
          <Link className="mt-1" onClick={() => void companion.update((x) => ({ ...x, lastStop: null }))}>
            OK
          </Link>
        </Card>
      )}

      {incomplete.map((s) => (
        <Card key={s.id}>
          <p className="text-[13px] font-semibold text-ink">{t('incomplete')}</p>
          <p className="mt-0.5 text-[12px] text-ink-2">{t('incompleteHint', { size: fmtBytes(s.bytes) })}</p>
          <div className="mt-1.5 flex gap-3">
            <Link onClick={() => void recover(s)}>{t('recover')}</Link>
            <Link onClick={() => void mediaStore.purge(s.id).then(() => setIncomplete((l) => l.filter((x) => x.id !== s.id)))}>{t('discard')}</Link>
          </div>
        </Card>
      ))}

      {done ? (
        <Done t={t} r={done} transcriptionReady={transcriptionReady} onTranscribe={() => (transcriptionReady === false ? openApp() : openApp(done.interviewId))} onAttach={() => openApp(done.interviewId)} onDownload={() => void download(done)} onDelete={() => void remove(done)} onNew={() => setDoneId('')} />
      ) : (
        <>
          {host && (
            <Card>
              <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{t('meeting.on', { host: t(`host.${host}` as CompanionKey) })}</p>
              {matches.length === 1 && matches[0].id !== selected?.id && (
                <div className="mt-1.5">
                  <p className="text-[13px] font-semibold text-ink">{t('meeting.found')}</p>
                  <p className="text-[13px] text-ink">
                    {matches[0].company} — {matches[0].role}
                    {matches[0].round && <span className="text-ink-3"> · {matches[0].round}</span>}
                  </p>
                  <Btn className="mt-1.5" onClick={() => select(matches[0].id)}>
                    {t('meeting.use')}
                  </Btn>
                </div>
              )}
              {matches.length > 1 && (
                <div className="mt-1.5">
                  <p className="text-[12.5px] text-ink">{t('meeting.several')}</p>
                  {matches.map((m) => (
                    <button key={m.id} type="button" onClick={() => select(m.id)} className={cn('mt-1 block w-full rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink', m.id === selected?.id ? 'bg-black/[0.08]' : 'bg-[#f5f5f7] hover:bg-black/[0.06]')}>
                      {m.company} — {m.role} {m.round && <span className="text-ink-3">· {m.round}</span>} {m.date && <span className="text-ink-3">· {m.date}</span>}
                    </button>
                  ))}
                </div>
              )}
              {matches.length === 0 && <p className="mt-1 text-[12.5px] text-ink-2">{t('meeting.none')}</p>}
            </Card>
          )}

          <Card>
            <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{t('title')}</p>
            {selected ? (
              <div className="mt-1.5 flex flex-col gap-1 text-[12.5px]">
                <Row k={t('interview')} v={`${selected.company} — ${selected.role}`} />
                {selected.round && <Row k={t('round')} v={selected.round} />}
                <Row k={t('capture')} v={t('microphone')} />
                <p className="text-[11.5px] leading-relaxed text-ink-3">{t('micHint')}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="w-20 shrink-0 text-ink-3">{t('language')}</span>
                  <select value={cs.languageHint} onChange={(e) => setLang(e.target.value as LanguageHint)} aria-label={t('language')} className="rounded-lg bg-[#f5f5f7] px-2 py-1 text-[12.5px]">
                    {LANGUAGE_HINTS.map((l) => (
                      <option key={l} value={l}>
                        {t(`lang.${l}` as CompanionKey)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <p className="mt-1 text-[12.5px] text-ink-2">{interviews.length ? t('needInterview') : t('noInterviews')}</p>
            )}

            {interviews.length > 0 && (
              <select value={cs.selectedInterviewId} onChange={(e) => select(e.target.value)} aria-label={t('choose')} className="mt-2.5 w-full rounded-lg bg-[#f5f5f7] px-2 py-1.5 text-[12.5px]">
                <option value="">{t('chooseNone')}</option>
                {interviews.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.company} — {i.role}
                    {i.round ? ` · ${i.round}` : ''}
                    {i.date ? ` · ${i.date}` : ''}
                    {cs.drafts.some((d) => d.id === i.id) && !synced.some((s) => s.id === i.id) ? ` · ${t('create.pending')}` : ''}
                  </option>
                ))}
              </select>
            )}

            {creating ? (
              <div className="mt-2.5 flex flex-col gap-1.5 border-t border-black/[0.05] pt-2.5">
                <p className="text-[12.5px] font-medium text-ink">{t('create.title')}</p>
                {(['company', 'role', 'round'] as const).map((k) => (
                  <input key={k} value={creating[k]} onChange={(e) => setCreating({ ...creating, [k]: e.target.value })} placeholder={t(`create.${k}` as CompanionKey)} aria-label={t(`create.${k}` as CompanionKey)} className="rounded-lg bg-[#f5f5f7] px-2 py-1 text-[12.5px] focus:outline-none" />
                ))}
                <input type="date" value={creating.date} onChange={(e) => setCreating({ ...creating, date: e.target.value })} aria-label={t('create.date')} className="rounded-lg bg-[#f5f5f7] px-2 py-1 text-[12.5px] focus:outline-none" />
                <div className="flex gap-2">
                  <Btn primary disabled={!creating.company.trim() || !creating.role.trim()} onClick={() => void createInterview()}>
                    {t('create.confirm')}
                  </Btn>
                  <Btn onClick={() => setCreating(null)}>{t('cancel')}</Btn>
                </div>
              </div>
            ) : (
              <Link className="mt-2" onClick={() => setCreating({ company: '', role: '', round: '', date: today() })}>
                {t('create')}
              </Link>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/[0.05] pt-3">
              <Btn primary disabled={!selected} onClick={() => void start()}>
                ● {t('start')}
              </Btn>
              <Link onClick={() => openApp(selected?.id)}>{t('uploadExisting')}</Link>
            </div>
            {error && (
              <div role="alert" className="mt-2 rounded-xl bg-[#fbefee] px-2.5 py-2 text-[12.5px] text-[#a2524b]">
                {hasKey(`err.${error}`) ? t(`err.${error}` as CompanionKey) : hasKey(error) ? t(error as CompanionKey) : error}
                {(error === 'permission_denied' || error === 'no_device' || error === 'device_busy') && (
                  <div className="mt-1 flex gap-3">
                    <Link onClick={() => void start()}>{t('tryAgain')}</Link>
                    {error === 'permission_denied' && <Link onClick={openMicSettings}>{t('openSettings')}</Link>}
                  </div>
                )}
              </div>
            )}
            {notice && <p className="mt-2 text-[12.5px] text-ink-2">{notice}</p>}
          </Card>
        </>
      )}

      <Recent t={t} cs={cs} onOpen={(r) => setDoneId(r.id)} />
      <p className="px-1 text-[11.5px] leading-relaxed text-ink-3">{t('privacy')}</p>
    </>
  )

  async function createInterview() {
    if (!creating) return
    const id = crypto.randomUUID()
    const apps = st.profile?.applications.filter((a) => a.company.trim().toLowerCase() === creating.company.trim().toLowerCase()) ?? []
    const draft: AutofillInterview = { id, applicationId: apps.length === 1 ? apps[0].id : '', company: creating.company.trim(), role: creating.role.trim(), round: creating.round.trim(), date: creating.date, time: '', meetingUrl: host ? tabUrl : '', status: 'scheduled', hasTranscript: false, recordings: 0 }
    // Same Interview model in the app; created there next time it is open.
    await store.update((s) => ({ ...s, pendingActions: [...s.pendingActions, { id: crypto.randomUUID(), at: Date.now(), kind: 'create_interview', draft: { id, applicationId: draft.applicationId, company: draft.company, role: draft.role, round: draft.round, date: draft.date, meetingUrl: draft.meetingUrl } }] }))
    await companion.update((x) => ({ ...x, drafts: [...x.drafts, draft], selectedInterviewId: id }))
    setCreating(null)
  }

  async function download(r: CompanionRecording) {
    const blob = await mediaStore.getBlob(r.id).catch(() => undefined)
    if (!blob) return setError('recorder_error')
    const d = new Date(r.startedAt)
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const url = URL.createObjectURL(blob)
    const a = Object.assign(document.createElement('a'), { href: url, download: recordingFileName([r.label.company, r.label.role, r.label.round], date, extForMime(r.mimeType)) })
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function remove(r: CompanionRecording) {
    if (r.state !== 'delivered' && !confirm(t('deleteAsk'))) return
    await mediaStore.purge(r.id).catch(() => {})
    await store.update((s) => ({ ...s, pendingActions: s.pendingActions.filter((a) => !(a.kind === 'attach_recording' && a.recording.id === r.id)) }))
    await companion.update((x) => ({ ...x, recordings: x.recordings.filter((y) => y.id !== r.id) }))
    setDoneId('')
  }

  async function recover(s: ChunkSession) {
    const result = await recoverSession(s.id)
    setIncomplete((l) => l.filter((x) => x.id !== s.id))
    if (!result) return
    const m = s.meta
    const r: CompanionRecording = { id: s.id, interviewId: m.interviewId ?? '', purpose: 'real_interview', sourceType: 'microphone', mimeType: result.mimeType, fileSize: result.blob.size, durationSeconds: result.durationSeconds, startedAt: result.startedAt, stoppedAt: result.stoppedAt, languageHint: (m.languageHint as LanguageHint) || 'auto', notes: m.notes ?? '', label: { company: m.company ?? '', role: m.role ?? '', round: m.round ?? '' }, state: m.interviewId ? 'queued' : 'saved', error: 'recovered', createdAt: Date.now() }
    await companion.update((x) => ({ ...x, recordings: [...x.recordings.filter((y) => y.id !== r.id), r] }))
    if (r.interviewId) {
      const { label: _l, state: _s, error: _e, createdAt: _c, ...transfer } = r
      await store.update((x) => ({ ...x, pendingActions: [...x.pendingActions, { id: crypto.randomUUID(), at: Date.now(), kind: 'attach_recording', recording: transfer }] }))
    }
    setDoneId(r.id)
  }
}

function yesterday() {
  const d = new Date(Date.now() - 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <span className="w-20 shrink-0 text-ink-3">{k}</span>
      <span className="min-w-0 break-words text-ink">{v}</span>
    </div>
  )
}

/** During the interview: nothing competes for attention. */
function Live({ t, cs, rec }: { t: CompanionT; cs: CompanionState; rec: RecorderClient }) {
  const a = cs.active!
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (a.status !== 'recording') return
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [a.status])
  const secs = Math.floor((a.activeMs + (a.resumedAt ? Math.max(0, now - a.resumedAt) : 0)) / 1000)
  const paused = a.status === 'paused'
  const busy = a.status === 'starting' || a.status === 'stopping'
  const btn = 'inline-flex h-10 flex-1 items-center justify-center rounded-full text-[14px] font-medium disabled:opacity-40'
  return (
    <Card className="flex flex-col gap-1 py-4">
      <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{t('title')}</p>
      <p className="mt-1 text-[16px] font-semibold text-ink">{a.label.company}</p>
      <p className="text-[13.5px] text-ink">{a.label.role}</p>
      {a.label.round && <p className="text-[13.5px] text-ink-2">{a.label.round}</p>}
      <p className="mt-2 text-[12.5px] text-ink-2">{t('microphone')}</p>
      <p role="status" aria-live="polite" className="mt-1 flex items-center gap-2 text-[13.5px] font-semibold text-ink">
        <span aria-hidden="true" className={cn('size-2.5 rounded-full', paused ? 'bg-ink-3' : 'animate-pulse bg-[#d70015]')} />
        {a.status === 'starting' ? t('starting') : a.status === 'stopping' ? t('saving') : paused ? t('paused') : t('recording')}
      </p>
      <p className="text-[34px] font-semibold tracking-tight text-ink tabular-nums" aria-label={t('elapsed', { time: fmtClock(secs) })}>
        {fmtClock(secs)}
      </p>
      <div className="mt-2 flex gap-2">
        {paused ? (
          <button type="button" disabled={busy} onClick={() => void rec.resume()} aria-label={t('resumeLabel')} className={cn(btn, 'bg-white text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.12)]')}>
            {t('resume')}
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void rec.pause()} aria-label={t('pauseLabel')} className={cn(btn, 'bg-white text-ink shadow-[0_0_0_1px_rgba(0,0,0,0.12)]')}>
            {t('pause')}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => void rec.stop()} aria-label={t('stopLabel')} className={cn(btn, 'bg-ink text-white')}>
          {t('stop')}
        </button>
      </div>
      <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">{t('keepsGoing')}</p>
    </Card>
  )
}

function Done({ t, r, transcriptionReady, onTranscribe, onAttach, onDownload, onDelete, onNew }: { t: CompanionT; r: CompanionRecording; transcriptionReady: boolean | null; onTranscribe: () => void; onAttach: () => void; onDownload: () => void; onDelete: () => void; onNew: () => void }) {
  return (
    <Card>
      <p className="text-[14px] font-semibold text-ink">{t('done')}</p>
      <div className="mt-1.5 flex flex-col gap-1 text-[12.5px]">
        <Row k={t('interview')} v={[r.label.company, r.label.role, r.label.round].filter(Boolean).join(' · ') || '—'} />
        <Row k={t('duration')} v={fmtClock(r.durationSeconds)} />
        <Row k={t('capture')} v={t('microphone')} />
        <Row k={t('status')} v={t(r.state === 'queued' ? 'queued' : r.state === 'delivered' ? 'delivered' : 'savedLocally')} />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5">
        {r.interviewId && <Link onClick={onTranscribe}>{transcriptionReady === false ? t('setup') : t('transcribe')}</Link>}
        {r.state !== 'delivered' && <Link onClick={onDownload}>{t('download')}</Link>}
        {r.interviewId && <Link onClick={onAttach}>{t('attachTranscript')}</Link>}
        <Link onClick={onDelete}>{t('delete')}</Link>
      </div>
      <Btn className="mt-3" onClick={onNew}>
        {t('newRecording')}
      </Btn>
    </Card>
  )
}

function Recent({ t, cs, onOpen }: { t: CompanionT; cs: CompanionState; onOpen: (r: CompanionRecording) => void }) {
  const list = cs.recordings.filter((r) => r.state !== 'delivered').sort((a, b) => b.createdAt - a.createdAt)
  if (!list.length) return null
  return (
    <Card>
      <p className="text-[11.5px] font-medium tracking-wide text-ink-3 uppercase">{t('recent')}</p>
      {list.map((r) => (
        <button key={r.id} type="button" onClick={() => onOpen(r)} className="mt-1 block w-full rounded-lg bg-[#f5f5f7] px-2 py-1.5 text-left text-[12.5px] text-ink hover:bg-black/[0.06]">
          {new Date(r.startedAt).toLocaleDateString()} · {fmtClock(r.durationSeconds)} · {r.label.company || '—'} <span className="text-ink-3">· {t(r.state === 'queued' ? 'queued' : 'savedLocally')}</span>
        </button>
      ))}
    </Card>
  )
}
