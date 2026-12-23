import { useState, type ReactNode } from 'react'
import { useCalendar } from '../../calendar/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews, type InterviewDraft } from '../../interview/context'
import { formatDateLabel } from './format'
import { normalizeUrl } from '../../lib/format'
import { studioResumeId } from '../../lib/studio'
import { INTERVIEW_TYPES, scheduleOf, type InterviewLang, type InterviewType } from '../../lib/interviews'
import { useMarket } from '../../market/context'
import type { Job } from '../../types/job'
import { Segmented } from '../ui/Segmented'
import { Group, NavButton, Sheet } from '../ui/Sheet'
import { Switch } from '../ui/Switch'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-4 border-b border-black/[0.06] px-4 last:border-0">
      <span className="w-24 shrink-0 text-[14px] text-ink">{label}</span>
      {children}
    </label>
  )
}
const input = 'min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none'
const select = 'ml-auto min-w-0 max-w-[65%] bg-transparent py-2.5 text-right text-[14px] text-ink focus:outline-none'
const DURATIONS = [15, 30, 45, 60, 90, 120]

/**
 * New Interview (from an application, the Studio, a calendar event or the Tracker),
 * or edit an existing one. Never creates a duplicate: an existing interview for
 * the same application, date and round is opened instead.
 */
export function InterviewSheet({ jobs, interviewId, onClose }: { jobs: Job[]; interviewId?: string; onClose: () => void }) {
  const { t, lang, locale } = useI18n()
  const { market: activeMarket } = useMarket()
  const { events } = useCalendar()
  const api = useInterviews()
  const existing = interviewId ? api.interviews.find((i) => i.id === interviewId) : undefined
  const target = api.createTarget
  const fromEvent = target?.eventId ? events.find((e) => e.id === target.eventId) : undefined

  const [draft, setDraft] = useState<InterviewDraft>(() => {
    if (existing) {
      const s = scheduleOf(existing, events)
      const { id: _i, createdAt: _c, updatedAt: _u, completedAt: _d, calendarEventId: _e, gamePlan: _g, storyIds: _s, storyNotes: _n, predictedQuestionIds: _p, practiceSessionIds: _ps, transcriptId: _t, reviewId: _r, learningIds: _l, recording: _rec, prep: _prep, ...rest } = existing
      return { ...rest, date: s.date, time: s.time, durationMinutes: s.duration }
    }
    const job = jobs.find((j) => j.id === (target?.applicationId || fromEvent?.jobId))
    const count = job ? api.interviews.filter((i) => i.applicationId === job.id).length : 0
    const studioLang = job?.studio?.language === 'both' ? 'mixed' : job?.studio?.language
    return {
      applicationId: job?.id ?? '',
      opportunityId: job?.opportunityId ?? '',
      company: job?.company ?? fromEvent?.company ?? '',
      role: job?.role ?? fromEvent?.role ?? '',
      market: job?.market ?? fromEvent?.market ?? activeMarket,
      round: lang === 'zh' ? `第 ${count + 1} 轮` : `Round ${count + 1}`,
      interviewType: fromEvent?.type === 'call' ? 'recruiter' : 'hiring_manager',
      language: studioLang || ((job?.market ?? activeMarket) === 'my' ? 'en' : lang),
      date: fromEvent?.date ?? '',
      time: fromEvent?.time ?? '',
      durationMinutes: fromEvent?.duration ?? 60,
      interviewerName: '',
      interviewerRole: '',
      meetingUrl: fromEvent?.meetingLink ?? '',
      status: 'scheduled',
      // The résumé actually used: the tailored copy if one was made, else the chosen base.
      resumeId: studioResumeId(job?.studio),
      notes: '',
    }
  })
  const [inCalendar, setInCalendar] = useState(existing ? !!existing.calendarEventId : true)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [removeEvent, setRemoveEvent] = useState(true)
  const set = <K extends keyof InterviewDraft>(k: K, v: InterviewDraft[K]) => setDraft((d) => ({ ...d, [k]: v }))

  const job = jobs.find((j) => j.id === draft.applicationId)
  const siblings = draft.applicationId ? api.interviews.filter((i) => i.applicationId === draft.applicationId && i.id !== existing?.id) : []
  const linkable = jobs.filter((j) => j.market === draft.market || j.id === draft.applicationId).sort((a, b) => b.updatedAt - a.updatedAt)
  const valid = !!(draft.company.trim() || draft.applicationId)

  const pickJob = (id: string) => {
    const j = jobs.find((x) => x.id === id)
    setDraft((d) => ({
      ...d,
      applicationId: id,
      opportunityId: j?.opportunityId ?? '',
      company: j?.company ?? d.company,
      role: j?.role ?? d.role,
      market: j?.market ?? d.market,
      resumeId: studioResumeId(j?.studio),
    }))
  }

  const save = async () => {
    setSaving(true)
    const clean = { ...draft, meetingUrl: draft.meetingUrl.trim() ? normalizeUrl(draft.meetingUrl) : '' }
    try {
      if (existing) {
        api.updateInterview(existing.id, { ...clean })
        await api.setSchedule(existing.id, { date: clean.date, time: clean.time, duration: clean.durationMinutes }, inCalendar)
        onClose()
        return
      }
      // Same application, same day and round → it's the same interview.
      const dup = siblings.find((i) => i.date && i.date === clean.date && i.round.trim() === clean.round.trim())
      if (dup) {
        api.closeCreate()
        api.openInterview(dup.id)
        return
      }
      const id = await api.createInterview(clean, inCalendar, target?.eventId)
      api.closeCreate()
      api.openInterview(id)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      onClose={onClose}
      labelledBy="iv-sheet-title"
      nav={[
        <NavButton key="l" onClick={onClose}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="iv-sheet-title" className="text-[15px] font-semibold text-ink">
          {t(existing ? 'iv.edit' : 'iv.new')}
        </h2>,
        <NavButton key="r" strong disabled={!valid || saving} onClick={() => void save()}>
          {t(existing ? 'modal.done' : 'modal.add')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-4 py-5">
        {siblings.length > 0 && !existing && (
          <Group title={t('iv.existingForApp')}>
            {siblings.map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => {
                  api.closeCreate()
                  api.openInterview(i.id)
                }}
                className="flex min-h-11 w-full items-center gap-3 border-b border-black/[0.06] px-4 text-left last:border-0 hover:bg-black/[0.02]"
              >
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                  {[i.round, t(`ivt.${i.interviewType}` as MessageKey)].filter(Boolean).join(' · ')}
                </span>
                <span className="text-[12.5px] text-ink-3">{i.date ? formatDateLabel(i.date, locale) : t('iv.noDate')}</span>
                <span className="text-[12.5px] font-medium text-[#0071e3]">{t('iv.open')}</span>
              </button>
            ))}
          </Group>
        )}

        <Group title={t('iv.f.application')} footer={job ? t('iv.inherits') : undefined}>
          <Row label={t('iv.f.application')}>
            <select className={select} value={draft.applicationId} onChange={(e) => pickJob(e.target.value)} disabled={!!existing?.applicationId}>
              <option value="">{t('iv.noApplication')}</option>
              {linkable.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.company} — {j.role}
                </option>
              ))}
            </select>
          </Row>
          {!job && (
            <>
              <Row label={t('field.company')}>
                <input className={input} value={draft.company} onChange={(e) => set('company', e.target.value)} placeholder={t('iv.companyPh')} />
              </Row>
              <Row label={t('field.role')}>
                <input className={input} value={draft.role} onChange={(e) => set('role', e.target.value)} placeholder={t('iv.rolePh')} />
              </Row>
            </>
          )}
        </Group>

        <Group>
          <Row label={t('iv.f.round')}>
            <input className={input} value={draft.round} onChange={(e) => set('round', e.target.value)} />
          </Row>
          <Row label={t('iv.f.type')}>
            <select className={select} value={draft.interviewType} onChange={(e) => set('interviewType', e.target.value as InterviewType)}>
              {INTERVIEW_TYPES.map((x) => (
                <option key={x} value={x}>
                  {t(`ivt.${x}` as MessageKey)}
                </option>
              ))}
            </select>
          </Row>
          <div className="flex min-h-11 flex-wrap items-center gap-3 px-4 py-2">
            <span className="w-24 shrink-0 text-[14px] text-ink">{t('iv.f.language')}</span>
            <Segmented<InterviewLang>
              label={t('iv.f.language')}
              size="sm"
              value={draft.language}
              onChange={(v) => set('language', v)}
              options={[
                { value: 'en', label: 'English' },
                { value: 'zh', label: '中文' },
                { value: 'mixed', label: t('iv.mixed') },
              ]}
            />
          </div>
        </Group>

        <Group title={t('iv.f.when')}>
          <Row label={t('event.date')}>
            <input type="date" className={`${input} text-right`} value={draft.date} onChange={(e) => set('date', e.target.value)} />
          </Row>
          <Row label={t('event.time')}>
            <input type="time" className={`${input} text-right`} value={draft.time} onChange={(e) => set('time', e.target.value)} />
          </Row>
          <Row label={t('event.duration')}>
            <select className={select} value={draft.durationMinutes} onChange={(e) => set('durationMinutes', Number(e.target.value))}>
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  {t('iv.minutes', { n: m })}
                </option>
              ))}
            </select>
          </Row>
          <div className="flex min-h-11 items-center gap-3 px-4 py-2">
            <span className="flex-1 text-[14px] text-ink">{t('iv.f.inCalendar')}</span>
            <Switch label={t('iv.f.inCalendar')} checked={inCalendar} onChange={setInCalendar} />
          </div>
        </Group>

        <Group title={t('iv.f.interviewer')}>
          <Row label={t('iv.f.interviewerName')}>
            <input className={input} value={draft.interviewerName} onChange={(e) => set('interviewerName', e.target.value)} placeholder={t('iv.optional')} />
          </Row>
          <Row label={t('iv.f.interviewerRole')}>
            <input className={input} value={draft.interviewerRole} onChange={(e) => set('interviewerRole', e.target.value)} placeholder={t('iv.optional')} />
          </Row>
          <Row label={t('iv.f.meeting')}>
            <input className={input} value={draft.meetingUrl} onChange={(e) => set('meetingUrl', e.target.value)} placeholder="https://" />
          </Row>
        </Group>

        {existing && (
          <Group footer={confirmDelete ? t('iv.deleteHint') : undefined}>
            {confirmDelete && existing.calendarEventId && (
              <div className="flex min-h-11 items-center gap-3 border-b border-black/[0.06] px-4 py-2">
                <span className="flex-1 text-[14px] text-ink">{t('iv.alsoRemoveEvent')}</span>
                <Switch label={t('iv.alsoRemoveEvent')} checked={removeEvent} onChange={setRemoveEvent} />
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true)
                void api.deleteInterview(existing.id, removeEvent).then(() => {
                  onClose()
                  location.hash = 'interviews'
                })
              }}
              className="flex min-h-11 w-full items-center justify-center text-[14px] text-[#d70015] hover:bg-[#d70015]/[0.04]"
            >
              {t(confirmDelete ? 'iv.deleteConfirm' : 'iv.delete')}
            </button>
          </Group>
        )}
      </div>
    </Sheet>
  )
}
