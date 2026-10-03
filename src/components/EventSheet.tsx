import { useState, type ReactNode } from 'react'
import { useCalendar } from '../calendar/context'
import { errorText, useI18n } from '../i18n/context'
import { EVENT_META, EVENT_TYPES, isoDate, type CalendarEvent, type EventInput, type EventType } from '../lib/events'
import { cn, normalizeUrl } from '../lib/format'
import { googleTemplateUrl } from '../lib/googleCalendar'
import { downloadICS } from '../lib/ics'
import { MARKET_IDS, MARKETS } from '../lib/markets'
import { useMarket } from '../market/context'
import type { Job } from '../types/job'
import { Icon } from './ui/Icon'
import { Segmented } from './ui/Segmented'
import { Group, NavButton, Sheet } from './ui/Sheet'
import { Switch } from './ui/Switch'
import { useInterviews } from '../interview/context'

const DURATIONS = [15, 30, 45, 60, 90, 120, 180]

function Row({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="flex min-h-11 items-center gap-4 px-4 not-last:border-b not-last:border-black/[0.06]">
      <span className="w-24 shrink-0 text-[14px] text-ink">{label}</span>
      {children}
    </label>
  )
}

const inputClass = 'min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none'
const pickerClass = 'ml-auto bg-transparent py-2.5 text-[14px] text-ink focus:outline-none [&::-webkit-calendar-picker-indicator]:ml-1.5 [&::-webkit-calendar-picker-indicator]:opacity-40'

/** Create or edit a calendar event. Rendered once at app level; opened via `useCalendar().openEditor`. */
export function EventSheet({ jobs }: { jobs: Job[] }) {
  const { t, lang } = useI18n()
  const { market: activeMarket } = useMarket()
  const { editor, closeEditor, saveEvent, deleteEvent, settings } = useCalendar()
  const existing = editor && 'event' in editor ? editor.event : null

  const [form, setForm] = useState<EventInput>(() => {
    if (existing) return { ...existing }
    const draft = editor && 'draft' in editor ? editor.draft : {}
    const type = draft.type ?? 'interview'
    return {
      type,
      title: '',
      date: isoDate(new Date()),
      time: EVENT_META[type].allDay ? '' : '10:00',
      duration: EVENT_META[type].duration,
      jobId: '',
      company: '',
      role: '',
      market: activeMarket,
      notes: '',
      meetingLink: '',
      google: null,
      ...draft,
      goalId: draft.goalId ?? '',
      interviewId: draft.interviewId ?? '',
    }
  })
  const [savedId, setSavedId] = useState<string | null>(existing?.id ?? null)
  const [sync, setSync] = useState(settings.autoSync || !!existing?.google)
  const [timeTouched, setTimeTouched] = useState(!!existing)
  const [saving, setSaving] = useState(false)
  const [syncError, setSyncError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const connected = !!settings.account
  const interviewApi = useInterviews()
  // An interview event opens its Interview Workspace (or creates one, linked to this event — never a duplicate).
  const linkedInterview = existing ? interviewApi.interviews.find((i) => i.id === existing.interviewId || i.calendarEventId === existing.id) : undefined
  const set = <K extends keyof EventInput>(key: K, value: EventInput[K]) => setForm((f) => ({ ...f, [key]: value }))
  const valid = !!form.date && (!!form.company.trim() || !!form.title.trim() || !!form.jobId)

  // Applications on the event's market board, newest first; keep the linked one even if it moved.
  const linkable = jobs.filter((j) => j.market === form.market || j.id === form.jobId).sort((a, b) => b.updatedAt - a.updatedAt)

  const chooseType = (type: EventType) =>
    setForm((f) =>
      timeTouched
        ? { ...f, type }
        : { ...f, type, time: EVENT_META[type].allDay ? '' : f.time || '10:00', duration: EVENT_META[type].duration },
    )

  const linkJob = (id: string) => {
    const job = jobs.find((j) => j.id === id)
    setForm((f) => (job ? { ...f, jobId: job.id, company: job.company, role: job.role, market: job.market } : { ...f, jobId: '' }))
  }

  /** The event as it would be saved, for .ics and Google links before saving. */
  const preview = (): CalendarEvent => ({
    ...form,
    meetingLink: normalizeUrl(form.meetingLink),
    id: savedId ?? `draft-${form.date}`,
    createdAt: existing?.createdAt ?? 0,
    updatedAt: 0,
  })

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!valid || saving) return
    setSaving(true)
    setSyncError('')
    const input: EventInput = { ...form, title: form.title.trim(), meetingLink: normalizeUrl(form.meetingLink), notes: form.notes.trim() }
    // saveEvent requests the Google token synchronously, inside this click.
    void saveEvent(input, savedId, connected && sync).then((result) => {
      setSaving(false)
      setSavedId(result.id)
      if (result.syncError) setSyncError(t('event.syncFailed', { reason: errorText(result.syncError, t) }))
      else closeEditor()
    })
  }

  return (
    <Sheet
      as="form"
      onClose={closeEditor}
      onSubmit={submit}
      labelledBy="event-title"
      nav={[
        <NavButton key="l" onClick={closeEditor}>
          {t('modal.cancel')}
        </NavButton>,
        <h2 key="c" id="event-title" className="text-[15px] font-semibold text-ink">
          {savedId ? t('event.edit') : t('event.new')}
        </h2>,
        <NavButton key="r" type="submit" strong disabled={!valid || saving}>
          {savedId ? t('modal.done') : t('modal.add')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        {syncError && (
          <p className="flex gap-2.5 rounded-2xl bg-white px-4 py-3 text-[13px] text-[#a2524b]">
            <Icon name="warning" className="mt-0.5 size-4 shrink-0" />
            {syncError}
          </p>
        )}

        <Group title={t('event.type')}>
          <div className="grid grid-cols-2 gap-1 p-1.5">
            {EVENT_TYPES.map((type) => (
              <button
                key={type.id}
                type="button"
                aria-pressed={form.type === type.id}
                onClick={() => chooseType(type.id)}
                className={cn(
                  'flex h-9 items-center gap-2 rounded-xl px-3 text-left text-[12.5px] font-medium transition-all duration-200',
                  form.type === type.id ? 'bg-ink text-white' : 'text-ink-2 hover:bg-black/[0.035]',
                )}
              >
                <Icon name={type.icon} className="size-3.5 shrink-0" />
                <span className="truncate">{type.label[lang]}</span>
              </button>
            ))}
          </div>
        </Group>

        <Group>
          <Row label={t('event.application')} htmlFor="event-job">
            <select
              id="event-job"
              value={form.jobId}
              onChange={(e) => linkJob(e.target.value)}
              className="ml-auto max-w-[60%] truncate bg-transparent py-2.5 text-right text-[14px] text-ink focus:outline-none"
            >
              <option value="">{t('event.none')}</option>
              {linkable.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.company} — {j.role}
                </option>
              ))}
            </select>
          </Row>
          {!form.jobId && (
            <>
              <Row label={t('modal.company')}>
                <input className={inputClass} value={form.company} placeholder={t('ph.company')} onChange={(e) => set('company', e.target.value)} />
              </Row>
              <Row label={t('modal.role')}>
                <input className={inputClass} value={form.role} placeholder={t('ph.role')} onChange={(e) => set('role', e.target.value)} />
              </Row>
              <div className="flex min-h-11 items-center gap-4 px-4">
                <span className="w-24 shrink-0 text-[14px] text-ink">{t('modal.market')}</span>
                <div className="ml-auto">
                  <Segmented
                    label={t('modal.market')}
                    size="sm"
                    value={form.market}
                    onChange={(m) => set('market', m)}
                    options={MARKET_IDS.map((m) => ({ value: m, label: MARKETS[m].label[lang] }))}
                  />
                </div>
              </div>
            </>
          )}
          <Row label={t('event.title')}>
            <input className={inputClass} value={form.title} placeholder={t('event.titlePh')} onChange={(e) => set('title', e.target.value)} />
          </Row>
        </Group>

        <Group>
          <Row label={t('event.date')}>
            <input type="date" required className={pickerClass} value={form.date} onChange={(e) => set('date', e.target.value)} />
          </Row>
          <div className="flex min-h-11 items-center gap-4 border-b border-black/[0.06] px-4">
            <span className="flex-1 text-[14px] text-ink">{t('event.allDay')}</span>
            <Switch
              label={t('event.allDay')}
              checked={!form.time}
              onChange={(allDay) => {
                setTimeTouched(true)
                set('time', allDay ? '' : '10:00')
              }}
            />
          </div>
          {form.time && (
            <>
              <Row label={t('event.time')}>
                <input
                  type="time"
                  className={pickerClass}
                  value={form.time}
                  onChange={(e) => {
                    setTimeTouched(true)
                    set('time', e.target.value || '10:00')
                  }}
                />
              </Row>
              <Row label={t('event.duration')} htmlFor="event-duration">
                <select
                  id="event-duration"
                  value={form.duration}
                  onChange={(e) => set('duration', Number(e.target.value))}
                  className="ml-auto bg-transparent py-2.5 text-right text-[14px] text-ink focus:outline-none"
                >
                  {[...new Set([...DURATIONS, form.duration])].sort((a, b) => a - b).map((m) => (
                    <option key={m} value={m}>
                      {m < 60 || m % 60 ? t('event.minutes', { n: m }) : t('event.hours', { n: m / 60 })}
                    </option>
                  ))}
                </select>
              </Row>
            </>
          )}
          <Row label={t('event.link')}>
            <input
              className={inputClass}
              value={form.meetingLink}
              placeholder={t('event.linkPh')}
              inputMode="url"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => set('meetingLink', e.target.value)}
            />
          </Row>
        </Group>

        {existing && (form.type === 'interview' || form.type === 'call') && (
          <Group footer={linkedInterview ? undefined : t('iv.fromEventHint')}>
            <button
              type="button"
              onClick={() => {
                closeEditor()
                if (linkedInterview) interviewApi.openInterview(linkedInterview.id)
                else interviewApi.openCreate({ eventId: existing.id, applicationId: existing.jobId || undefined })
              }}
              className="flex min-h-11 w-full items-center gap-3 px-4 text-left text-[14px] text-[#0071e3] hover:bg-black/[0.02]"
            >
              <Icon name="chat" className="size-4" />
              <span className="flex-1">{linkedInterview ? t('iv.openWorkspace') : t('iv.createWorkspace')}</span>
              <Icon name="chevronRight" className="size-4 text-ink-3" />
            </button>
          </Group>
        )}

        <Group title={t('event.notes')}>
          <textarea
            rows={3}
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            placeholder={t('event.notesPh')}
            className="block w-full resize-none bg-transparent px-4 py-3 text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none"
          />
        </Group>

        <Group title={t('event.addToCalendar')} footer={connected ? undefined : t('event.connectHint')}>
          {connected ? (
            <div className="flex min-h-12 items-center gap-3 border-b border-black/[0.06] px-4">
              <Icon name="calendar" className="size-4 shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] text-ink">{form.google ? t('event.syncedGoogle') : t('event.syncGoogle')}</span>
                <span className="block truncate text-[11.5px] text-ink-3">{settings.calendarName || settings.account}</span>
              </span>
              <Switch label={t('event.syncGoogle')} checked={sync} onChange={setSync} />
            </div>
          ) : (
            <a
              href={googleTemplateUrl(preview(), lang)}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-12 items-center gap-3 border-b border-black/[0.06] px-4 text-[14px] text-ink transition-colors hover:bg-black/[0.025]"
            >
              <Icon name="calendar" className="size-4 shrink-0 text-ink-3" />
              <span className="flex-1">{t('event.googleLink')}</span>
              <Icon name="arrowUpRight" className="size-4 text-ink-3" />
            </a>
          )}
          <button
            type="button"
            onClick={() => downloadICS([preview()], lang, `${(form.company || 'event').replace(/[^\p{L}\p{N}]+/gu, '-')}-${form.date}.ics`)}
            className="flex min-h-12 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-black/[0.025]"
          >
            <Icon name="download" className="size-4 shrink-0 text-ink-3" />
            <span className="flex-1 text-[14px] text-ink">{t('event.ics')}</span>
            <span className="text-[12px] text-ink-3">{t('event.icsDetail')}</span>
          </button>
        </Group>

        {savedId && (
          <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true)
                void deleteEvent(savedId)
                closeEditor()
              }}
              onBlur={() => setConfirmDelete(false)}
              className="flex h-11 w-full items-center justify-center gap-2 text-[14px] font-medium text-[#d70015] transition-colors hover:bg-[#d70015]/[0.04]"
            >
              <Icon name="trash" className="size-4" />
              {confirmDelete ? t('modal.deleteConfirm') : t('event.delete')}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  )
}
