import { Fragment, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useI18n } from '../i18n/context'
import { STAGES } from '../lib/stages'
import { cn, normalizeUrl, todayISO } from '../lib/format'
import type { FitAnalysis, Job, JobInput, StageId } from '../types/job'
import { FitPanel } from './FitPanel'
import { JobActions } from './JobActions'
import { JobCalendarGroup } from './JobCalendarGroup'
import { ApplicationInterviews } from './interview/ApplicationInterviews'
import { ApplicationDates, type ApplicationDatesValue } from './ApplicationDates'
import { MARKETS, type Market } from '../lib/markets'
import { COUNTRIES, countryOf, inferCountry, normalizeCountry, regionOf } from '../lib/countries'
import { useMarket } from '../market/context'
import { Icon } from './ui/Icon'
import { Group, NavButton, Sheet } from './ui/Sheet'
import { Segmented } from './ui/Segmented'
import { StageDot } from './ui/StageDot'

export type JobModalTab = 'details' | 'fit'

interface JobModalProps {
  /** The job being edited; omit to create a new one. */
  job?: Job
  defaultStatus?: StageId
  /** Market for a new job (the active one). */
  market?: Market
  initialTab?: JobModalTab
  profile: string
  profileEmpty: boolean
  onClose: () => void
  /** `calendar` says which deadlines the user wants on the Calendar. */
  onSave: (input: JobInput, calendar: ApplicationDatesValue['calendar']) => void
  onDelete?: () => void
  /** Persist a fresh analysis right away, before the sheet is saved. */
  onAnalysis?: (analysis: FitAnalysis, jd: string) => void
  onOpenProfile: () => void
  onViewInCalendar?: (jobId: string) => void
  /** JD of the Discover opportunity this application came from; used when the job has none of its own. */
  linkedJd?: string
  onOpenStudio?: () => void
}

const emptyInput = (status: StageId, market: Market): JobInput => ({
  company: '',
  role: '',
  location: '',
  salary: '',
  link: '',
  status,
  appliedDate: status === 'wishlist' ? '' : todayISO(),
  notes: '',
  jd: '',
  source: '',
  analysis: null,
  market,
  country: '',
})

/** One row of an iOS-style inset grouped list. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-4 px-4 not-last:border-b not-last:border-black/[0.06]">
      <span className="w-24 shrink-0 text-[14px] text-ink">{label}</span>
      {children}
    </label>
  )
}

const inputClass =
  'min-w-0 flex-1 bg-transparent py-2.5 text-right text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none'

export function JobModal({
  job,
  defaultStatus = 'wishlist',
  market: activeMarket,
  initialTab = 'details',
  profile,
  profileEmpty,
  onClose,
  onSave,
  onDelete,
  onAnalysis,
  onOpenProfile,
  onViewInCalendar,
  linkedJd = '',
  onOpenStudio,
}: JobModalProps) {
  const { t, lang } = useI18n()
  const { market: currentMarket } = useMarket()
  const [form, setForm] = useState<JobInput>(() => (job ? { ...job, country: countryOf(job) } : emptyInput(defaultStatus, activeMarket ?? currentMarket)))
  /** Once the country is typed by hand, the location no longer fills it in. */
  const countryTouched = useRef(!!job)
  const [tab, setTab] = useState<JobModalTab>(initialTab)
  const [calendar, setCalendar] = useState<ApplicationDatesValue['calendar']>(() => ({
    deadline: !job?.applicationDeadline || !!job.dateEvents?.deadline,
    offer: !job?.offerDeadline || !!job.dateEvents?.offer,
  }))
  const [confirmDelete, setConfirmDelete] = useState(false)
  const autoFocused = useRef(false)
  const isValid = form.company.trim() !== '' && form.role.trim() !== ''

  const set = <K extends keyof JobInput>(key: K, value: JobInput[K]) => setForm((f) => ({ ...f, [key]: value }))

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    if (!isValid) return
    onSave({
      ...form,
      company: form.company.trim(),
      role: form.role.trim(),
      location: form.location.trim(),
      salary: form.salary.trim(),
      link: normalizeUrl(form.link),
      notes: form.notes.trim(),
      jd: form.jd.trim(),
      country: normalizeCountry(form.country ?? ''),
      market: regionOf(normalizeCountry(form.country ?? ''), form.market),
      // Unknown dates stay empty — nothing is invented.
      nextAction: form.nextAction?.trim() || undefined,
      followUpDate: form.followUpDate || undefined,
      applicationDeadline: form.applicationDeadline || undefined,
      offerDeadline: form.offerDeadline || undefined,
    }, calendar)
  }

  return (
    <Sheet
      as="form"
      onClose={onClose}
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()
      }}
      labelledBy="job-modal-title"
      className={cn(tab === 'fit' && 'sm:max-w-[640px]')}
      nav={[
        <NavButton key="l" onClick={onClose}>{t('modal.cancel')}</NavButton>,
        <Fragment key="c">
          <h2 id="job-modal-title" className="sr-only">
            {job ? t('modal.edit') : t('modal.new')}
          </h2>
          <Segmented
            label={t('modal.section')}
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'details', label: t('modal.tabDetails') },
              { value: 'fit', label: t('modal.tabFit') },
            ]}
          />
        </Fragment>,
        <NavButton key="r" type="submit" strong disabled={!isValid}>
          {job ? t('modal.done') : t('modal.add')}
        </NavButton>,
      ]}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-4 pt-5 pb-6 sm:px-5">
        {tab === 'fit' ? (
          <FitPanel
            form={form.jd ? form : { ...form, jd: linkedJd }}
            profile={profile}
            profileEmpty={profileEmpty}
            onJdChange={(jd) => set('jd', jd)}
            onAnalysis={(analysis) => {
              setForm((f) => ({ ...f, analysis }))
              onAnalysis?.(analysis, form.jd)
            }}
            onOpenProfile={onOpenProfile}
          />
        ) : (
          <>
            {onOpenStudio && (
              <button
                type="button"
                onClick={onOpenStudio}
                className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left shadow-[0_0_0_1px_rgba(0,0,0,0.05)] transition-colors hover:bg-[#fafafa]"
              >
                <Icon name="doc" className="size-4 text-ink-2" />
                <span className="flex-1 text-[14px] font-medium text-ink">{t('st.open')}</span>
                <Icon name="chevronRight" className="size-4 text-ink-3" />
              </button>
            )}

            <Group>
              <Row label={t('modal.company')}>
                <input
                  ref={(el) => {
                    if (el && !job && !autoFocused.current) {
                      autoFocused.current = true
                      el.focus()
                    }
                  }}
                  className={inputClass}
                  placeholder={t('ph.company')}
                  value={form.company}
                  onChange={(e) => set('company', e.target.value)}
                  required
                />
              </Row>
              <Row label={t('modal.role')}>
                <input
                  className={inputClass}
                  placeholder={t('ph.role')}
                  value={form.role}
                  onChange={(e) => set('role', e.target.value)}
                  required
                />
              </Row>
            </Group>

            <Group title={t('modal.status')}>
              <div className="grid grid-cols-3 gap-1 p-1.5">
                {STAGES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={form.status === s.id}
                    onClick={() => set('status', s.id)}
                    className={cn(
                      'flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-medium transition-all duration-200',
                      form.status === s.id
                        ? cn(s.tint, s.text, 'shadow-[inset_0_0_0_1px_rgba(0,0,0,0.04)]')
                        : 'text-ink-2 hover:bg-black/[0.035]',
                    )}
                  >
                    <StageDot stage={s.id} />
                    {s.label[lang]}
                  </button>
                ))}
              </div>
            </Group>

            <Group title={t('modal.details')}>
              <Row label={t('modal.location')}>
                <input className={inputClass} placeholder={t('ph.location')} value={form.location} onChange={(e) => {
                    const location = e.target.value
                    setForm((f) => {
                      if (countryTouched.current) return { ...f, location }
                      const country = inferCountry(location)
                      return { ...f, location, country, market: regionOf(country, f.market) }
                    })
                  }} />
              </Row>
              <Row label={t('modal.country')}>
                <input
                  className={inputClass}
                  list="job-country-options"
                  placeholder={t('ph.country')}
                  value={form.country ?? ''}
                  onChange={(e) => {
                    countryTouched.current = true
                    const country = e.target.value
                    setForm((f) => ({ ...f, country, market: regionOf(normalizeCountry(country), f.market) }))
                  }}
                />
                <datalist id="job-country-options">
                  {COUNTRIES.map((c) => (
                    <option key={c.name} value={lang === 'zh' ? c.zh : c.name} />
                  ))}
                </datalist>
              </Row>
              <Row label={t('modal.salary')}>
                <input className={inputClass} placeholder={t('ph.salary')} value={form.salary} onChange={(e) => set('salary', e.target.value)} />
              </Row>
              <Row label={t('modal.link')}>
                <input
                  className={inputClass}
                  placeholder={t('ph.link')}
                  inputMode="url"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={form.link}
                  onChange={(e) => set('link', e.target.value)}
                />
              </Row>
              <Row label={t('modal.applied')}>
                <input
                  type="date"
                  className={cn(
                    'ml-auto bg-transparent py-2.5 text-[14px] text-ink focus:outline-none',
                    '[&::-webkit-calendar-picker-indicator]:ml-1.5 [&::-webkit-calendar-picker-indicator]:opacity-40',
                    !form.appliedDate && 'text-ink-3/70',
                  )}
                  value={form.appliedDate}
                  onChange={(e) => set('appliedDate', e.target.value)}
                />
              </Row>
              <div className="flex min-h-11 items-center gap-4 border-b border-black/[0.06] px-4">
                <span className="w-24 shrink-0 text-[14px] text-ink">{t('modal.market')}</span>
                <span className="ml-auto py-2.5 text-[14px] text-ink-3" title={t('modal.regionHint')}>
                  {MARKETS[form.market].label[lang]}
                </span>
              </div>
              <Row label={t('modal.source')}>
                <input className={inputClass} placeholder={t('ph.source')} value={form.source} onChange={(e) => set('source', e.target.value)} />
              </Row>
            </Group>

            <ApplicationDates
              id={`job-${job?.id ?? 'new'}`}
              value={{
                nextAction: form.nextAction ?? '',
                followUpDate: form.followUpDate ?? '',
                applicationDeadline: form.applicationDeadline ?? '',
                offerDeadline: form.offerDeadline ?? '',
                calendar,
              }}
              onChange={(v) => {
                setForm((f) => ({ ...f, nextAction: v.nextAction, followUpDate: v.followUpDate, applicationDeadline: v.applicationDeadline, offerDeadline: v.offerDeadline }))
                setCalendar(v.calendar)
              }}
            />

            {job && onViewInCalendar && <JobCalendarGroup job={{ ...job, ...form }} onViewInCalendar={onViewInCalendar} />}
            {job && <ApplicationInterviews job={{ ...job, ...form }} onNavigate={onClose} />}

            {form.company.trim() && form.role.trim() && (
              <Group title={t('modal.actions')}>
                <JobActions
                  variant="rows"
                  job={{ company: form.company, role: form.role, link: normalizeUrl(form.link), location: form.location, jd: form.jd }}
                  market={form.market}
                  profile={profile}
                  profileEmpty={profileEmpty}
                />
              </Group>
            )}

            <Group title={t('modal.notes')}>
              <textarea
                rows={3}
                className="block w-full resize-none bg-transparent px-4 py-3 text-[14px] text-ink placeholder:text-ink-3/70 focus:outline-none"
                placeholder={t('ph.notes')}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
              />
            </Group>

            {onDelete && (
              <div className="overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.03)]">
                <button
                  type="button"
                  onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
                  onBlur={() => setConfirmDelete(false)}
                  className="flex h-11 w-full items-center justify-center gap-2 text-[14px] font-medium text-[#d70015] transition-colors hover:bg-[#d70015]/[0.04]"
                >
                  <Icon name="trash" className="size-4" />
                  {confirmDelete ? t('modal.deleteConfirm') : t('modal.delete')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}
