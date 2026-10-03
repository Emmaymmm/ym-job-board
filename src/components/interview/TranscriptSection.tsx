import { useRef, useState } from 'react'
import { useCareer } from '../../career/context'
import { errorText, useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { detectLang, fmtDuration } from '../../lib/answerSignals'
import { cn } from '../../lib/format'
import { familyOf } from '../../lib/questions'
import type { QuestionCategoryId } from '../../lib/schemas'
import { AUDIO_TYPES, readTranscriptFile, TEXT_TYPES, transcriptionProvider } from '../../lib/transcription'
import { cleanedText, looksLikeQuestion, parseTranscriptReport, type InterviewTranscript, type Speaker, type TranscriptSegment } from '../../lib/transcripts'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Switch } from '../ui/Switch'
import { AutoText, Card, Chip, EngineNote, ErrorText, LinkButton } from './ui'
import type { WorkspaceCtx } from './types'

const SPEAKERS: Speaker[] = ['interviewer', 'user', 'unknown']
type Extracted = { segmentIds: string[]; question: string; canonical: string; category: QuestionCategoryId; isFollowUp: boolean }

/** Paste or upload a transcript; correct speakers, text and question boundaries. Raw text is kept as imported. */
export function TranscriptSection({ ctx }: { ctx: WorkspaceCtx }) {
  const { t } = useI18n()
  const api = useInterviews()
  const { iv } = ctx
  const tr = api.transcripts.find((x) => x.id === iv.transcriptId)
  const [paste, setPaste] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLInputElement>(null)
  const recUrl = api.recordingUrl(iv.id)
  const provider = transcriptionProvider()

  const create = (rawText: string, sourceType: InterviewTranscript['sourceType'], fileName = '') => {
    const { segments, skipped } = parseTranscriptReport(rawText)
    setNotice(skipped ? t('tr.skipped', { n: skipped }) : '')
    const l = detectLang(rawText)
    const now = Date.now()
    const transcript: InterviewTranscript = { id: crypto.randomUUID(), interviewId: iv.id, sourceType, fileName, rawText, language: iv.language === 'mixed' ? 'mixed' : l, segments, createdAt: now, updatedAt: now }
    api.setTranscripts((prev) => [...prev, transcript])
    // Having a transcript means the interview happened.
    ctx.update({ transcriptId: transcript.id, status: iv.status === 'reviewed' ? 'reviewed' : 'completed', completedAt: iv.completedAt || now })
    setPaste('')
  }

  const upload = async (file: File) => {
    setError('')
    try {
      const r = await readTranscriptFile(file)
      create(r.text, r.sourceType, file.name)
    } catch (e) {
      setError(errorText(e, t))
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="rounded-2xl bg-white px-4 py-3 text-[12.5px] leading-relaxed text-ink-2 shadow-[0_0_0_1px_rgba(0,0,0,0.04)]">
        <Icon name="lock" className="mr-1.5 inline size-3.5 align-[-2px] text-ink-3" />
        {t('tr.privacy')}
      </p>

      {!tr && (
        <Card title={t('tr.add')}>
          <AutoText value={paste} onChange={setPaste} placeholder={t('tr.pastePh')} minRows={8} />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={!paste.trim()} onClick={() => create(paste, 'paste')}>
              {t('tr.import')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept={TEXT_TYPES}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void upload(f)
                e.target.value = ''
              }}
            />
            <Button icon="upload" onClick={() => fileRef.current?.click()}>
              {t('tr.upload')}
            </Button>
          </div>
          <p className="mt-2 text-[12px] text-ink-3">{t('tr.formats')}</p>
          <ErrorText>{error}</ErrorText>
        </Card>
      )}

      <Card title={t('tr.recording')} footer={provider ? t('tr.providerHint', { dest: provider.destination }) : t('tr.noProvider')}>
        {iv.recording ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13.5px] break-words text-ink">
              {iv.recording.name} <span className="text-ink-3">· {(iv.recording.size / 1048576).toFixed(1)} MB</span>
            </p>
            {recUrl ? (
              iv.recording.type.startsWith('video') ? (
                <video src={recUrl} controls className="w-full max-w-md rounded-xl" />
              ) : (
                <audio src={recUrl} controls className="w-full max-w-md" />
              )
            ) : (
              <p className="text-[12px] text-ink-3">{t('tr.recordingGone')}</p>
            )}
            <div className="flex flex-wrap gap-4">
              <Button className="h-8 px-3" disabled title={t('tr.noProvider')}>
                {t('tr.transcribe')}
              </Button>
              <LinkButton onClick={() => api.setRecording(iv.id, null)}>{t('tr.removeRecording')}</LinkButton>
            </div>
          </div>
        ) : (
          <>
            <input
              ref={audioRef}
              type="file"
              accept={AUDIO_TYPES}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) api.setRecording(iv.id, f)
                e.target.value = ''
              }}
            />
            <Button icon="upload" onClick={() => audioRef.current?.click()}>
              {t('tr.attachRecording')}
            </Button>
          </>
        )}
      </Card>

      {notice && tr && <p className="text-[12.5px] text-ink-2">{notice}</p>}
      {tr && <Editor key={tr.id} tr={tr} ctx={ctx} />}
    </div>
  )
}

function Editor({ tr, ctx }: { tr: InterviewTranscript; ctx: WorkspaceCtx }) {
  const { t } = useI18n()
  const { mode } = useCareer()
  const api = useInterviews()
  const { iv, replyLang } = ctx
  const [editing, setEditing] = useState<string | null>(null)
  const [showRaw, setShowRaw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [extracted, setExtracted] = useState<{ items: Extracted[]; picked: Set<number>; engine: 'ai' | 'demo' } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [alsoReview, setAlsoReview] = useState(false)
  const [alsoQuestions, setAlsoQuestions] = useState(false)
  const labels = [...new Set(tr.segments.map((s) => s.label).filter(Boolean))]
  const bank = new Set(api.questions.map((q) => q.family))
  const realHere = api.questions.filter((q) => q.phrasings.some((p) => p.real && p.interviewId === iv.id))

  const setSegments = (fn: (s: TranscriptSegment[]) => TranscriptSegment[]) =>
    api.setTranscripts((prev) => prev.map((x) => (x.id === tr.id ? { ...x, segments: fn(x.segments), updatedAt: Date.now() } : x)))
  const patchSeg = (id: string, p: Partial<TranscriptSegment>) => setSegments((segs) => segs.map((s) => (s.id === id ? { ...s, ...p } : s)))
  const setSpeaker = (id: string, speaker: Speaker) => setSegments((segs) => segs.map((s) => (s.id === id ? { ...s, speaker, question: speaker === 'interviewer' && looksLikeQuestion(s.text) } : s)))
  const mapLabel = (label: string, speaker: Speaker) => setSegments((segs) => segs.map((s) => (s.label === label ? { ...s, speaker, question: speaker === 'interviewer' && looksLikeQuestion(s.text) } : s)))
  const merge = (id: string) =>
    setSegments((segs) => {
      const i = segs.findIndex((s) => s.id === id)
      if (i < 1) return segs
      const prev = segs[i - 1]
      return [...segs.slice(0, i - 1), { ...prev, text: `${prev.text} ${segs[i].text}`.trim(), endTime: segs[i].endTime ?? prev.endTime }, ...segs.slice(i + 1)]
    })

  const extract = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await api.agent.extractQuestions({ language: replyLang, segments: tr.segments.map((s) => `[${s.id}] ${s.speaker === 'interviewer' ? 'Interviewer' : s.speaker === 'user' ? 'User' : 'Unknown'}: ${s.text}`) })
      const ids = new Set(tr.segments.map((s) => s.id))
      const items = r.questions.filter((q) => q.question.trim() && q.segmentIds.some((id) => ids.has(id)))
      // Pre-select everything not already recorded from this interview.
      const already = (q: Extracted) => api.questions.some((x) => x.family === familyOf(q.question, iv.company).key && x.phrasings.some((p) => p.real && p.interviewId === iv.id))
      setExtracted({ items, picked: new Set(items.flatMap((q, i) => (already(q) ? [] : [i]))), engine: mode === 'claude' ? 'ai' : 'demo' })
      // Mark the corrected question boundaries the extraction found.
      const qSegs = new Set(items.flatMap((q) => q.segmentIds))
      setSegments((segs) => segs.map((s) => (qSegs.has(s.id) && s.speaker !== 'user' ? { ...s, question: true } : s)))
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const addPicked = () => {
    if (!extracted) return
    // Real questions keep their original wording; repeats are recorded on the existing question, not duplicated.
    for (const i of extracted.picked) {
      const q = extracted.items[i]
      api.addQuestion({ text: q.question, canonical: q.canonical, category: q.category, source: 'real_interview', company: iv.company, role: iv.role, applicationId: iv.applicationId, interviewId: iv.id, lang: replyLang })
    }
    setExtracted(null)
  }

  const fmt = (s: number | null) => (s == null ? '' : fmtDuration(s))

  return (
    <>
      <Card
        title={t('tr.transcript')}
        action={
          <span className="text-[12px] text-ink-3">
            {tr.fileName || t(`tr.src.${tr.sourceType}` as MessageKey)} · {t('tr.segmentsN', { n: tr.segments.length })}
          </span>
        }
        footer={t('tr.correctHint')}
      >
        {labels.length > 0 && (
          <div className="mb-3 flex flex-col gap-1.5 rounded-xl bg-[#f5f5f7] p-3">
            <p className="text-[12px] font-medium text-ink-3">{t('tr.speakers')}</p>
            {labels.map((l) => {
              const cur = tr.segments.find((s) => s.label === l)?.speaker ?? 'unknown'
              return (
                <label key={l} className="flex min-w-0 items-center gap-3 text-[13px] text-ink">
                  <span className="min-w-0 flex-1 truncate">{l}</span>
                  <select value={cur} onChange={(e) => mapLabel(l, e.target.value as Speaker)} className="rounded-lg bg-white px-2 py-1 text-[13px] focus:outline-none">
                    {SPEAKERS.map((s) => (
                      <option key={s} value={s}>
                        {t(`spk.${s}` as MessageKey)}
                      </option>
                    ))}
                  </select>
                </label>
              )
            })}
            <p className="text-[11.5px] text-ink-3">{t('tr.speakerGuess')}</p>
          </div>
        )}
        <div className="flex flex-col divide-y divide-black/[0.05]">
          {tr.segments.map((s, i) => (
            <div key={s.id} className="min-w-0 py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <select
                  aria-label={t('tr.speaker')}
                  value={s.speaker}
                  onChange={(e) => setSpeaker(s.id, e.target.value as Speaker)}
                  className={cn('rounded-md px-1.5 py-0.5 text-[12px] font-medium focus:outline-none', s.speaker === 'interviewer' ? 'bg-ink text-white' : s.speaker === 'user' ? 'bg-black/[0.06] text-ink' : 'bg-transparent text-ink-3 ring-1 ring-black/10')}
                >
                  {SPEAKERS.map((x) => (
                    <option key={x} value={x}>
                      {t(`spk.${x}` as MessageKey)}
                    </option>
                  ))}
                </select>
                {s.label && s.label.toLowerCase() !== t(`spk.${s.speaker}` as MessageKey).toLowerCase() && <span className="text-[11.5px] text-ink-3">{s.label}</span>}
                {s.startTime != null && <span className="text-[11.5px] text-ink-3 tabular-nums">{fmt(s.startTime)}</span>}
                {s.speaker !== 'user' && (
                  <Chip active={s.question} onClick={() => patchSeg(s.id, { question: !s.question })} className="h-6 text-[11px]">
                    {t('tr.question')}
                  </Chip>
                )}
                <span className="ml-auto flex gap-3">
                  {i > 0 && (
                    <button type="button" onClick={() => merge(s.id)} className="text-[11.5px] text-ink-3 hover:text-ink">
                      {t('tr.merge')}
                    </button>
                  )}
                  <button type="button" onClick={() => setEditing(editing === s.id ? null : s.id)} className="text-[11.5px] text-ink-3 hover:text-ink">
                    {editing === s.id ? t('modal.done') : t('re.edit')}
                  </button>
                </span>
              </div>
              {editing === s.id ? (
                <AutoText value={s.text} onChange={(v) => patchSeg(s.id, { text: v })} minRows={2} className="mt-1.5" autoFocus />
              ) : (
                <p className={cn('mt-1 max-w-[75ch] text-[13.5px] leading-relaxed break-words whitespace-pre-wrap', s.speaker === 'interviewer' ? 'text-ink' : 'text-ink-2')}>{s.text}</p>
              )}
            </div>
          ))}
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button icon="sparkles" loading={busy} onClick={() => void extract()}>
          {t('tr.extract')}
        </Button>
        <Button variant="primary" onClick={() => ctx.goto('review')}>
          {t('tr.toReview')}
        </Button>
        <LinkButton onClick={() => setShowRaw((x) => !x)}>{showRaw ? t('tr.hideRaw') : t('tr.showRaw')}</LinkButton>
      </div>
      <ErrorText>{error}</ErrorText>

      {extracted && (
        <Card title={t('tr.extracted', { n: extracted.items.length })} action={<EngineNote engine={extracted.engine} />}>
          {extracted.items.length === 0 && <p className="text-[13px] text-ink-3">{t('tr.noneFound')}</p>}
          <div className="flex flex-col divide-y divide-black/[0.05]">
            {extracted.items.map((q, i) => {
              const fam = familyOf(q.question, iv.company).key
              return (
                <label key={i} className="flex min-w-0 cursor-pointer items-start gap-3 py-2">
                  <input
                    type="checkbox"
                    className="mt-1 accent-[#1d1d1f]"
                    checked={extracted.picked.has(i)}
                    onChange={() =>
                      setExtracted((x) => {
                        if (!x) return x
                        const picked = new Set(x.picked)
                        if (picked.has(i)) picked.delete(i)
                        else picked.add(i)
                        return { ...x, picked }
                      })
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] break-words text-ink">“{q.question}”</span>
                    <span className="block text-[12px] text-ink-3">
                      {t(`qc.${q.category}` as MessageKey)}
                      {q.isFollowUp && ` · ${t('tr.followUp')}`}
                      {bank.has(fam) && ` · ${t('tr.inBankMerge')}`}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="primary" disabled={!extracted.picked.size} onClick={addPicked}>
              {t('tr.addToBank', { n: extracted.picked.size })}
            </Button>
            <Button onClick={() => setExtracted(null)}>{t('modal.cancel')}</Button>
          </div>
        </Card>
      )}

      {realHere.length > 0 && (
        <p className="text-[12.5px] text-ink-2">
          {t('tr.inBankN', { n: realHere.length })} <LinkButton onClick={() => ctx.goto('questions')}>{t('tr.viewBank')}</LinkButton>
        </p>
      )}

      {showRaw && (
        <Card title={t('tr.raw')} footer={t('tr.rawHint')}>
          <pre className="max-h-96 overflow-auto text-[12.5px] leading-relaxed break-words whitespace-pre-wrap text-ink-2">{tr.rawText}</pre>
          {cleanedText(tr.segments) !== tr.rawText && <p className="mt-2 text-[11.5px] text-ink-3">{t('tr.corrected')}</p>}
        </Card>
      )}

      <Card title={t('tr.delete')}>
        {confirmDelete ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] text-ink-2">{t('tr.deleteHint')}</p>
            <label className="flex items-center gap-3 text-[13.5px] text-ink">
              <span className="flex-1">{t('tr.alsoReview')}</span>
              <Switch label={t('tr.alsoReview')} checked={alsoReview} onChange={setAlsoReview} />
            </label>
            <label className="flex items-center gap-3 text-[13.5px] text-ink">
              <span className="flex-1">{t('tr.alsoQuestions', { n: realHere.length })}</span>
              <Switch label={t('tr.alsoQuestions', { n: realHere.length })} checked={alsoQuestions} onChange={setAlsoQuestions} />
            </label>
            <div className="mt-1 flex gap-3">
              <Button variant="danger" onClick={() => api.deleteTranscript(tr.id, { review: alsoReview, questions: alsoQuestions })}>
                {t('tr.deleteConfirm')}
              </Button>
              <Button onClick={() => setConfirmDelete(false)}>{t('modal.cancel')}</Button>
            </div>
          </div>
        ) : (
          <LinkButton onClick={() => setConfirmDelete(true)} className="text-[#d70015]">
            {t('tr.deleteBtn')}
          </LinkButton>
        )}
      </Card>
    </>
  )
}
