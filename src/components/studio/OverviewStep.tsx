import { useCalendar } from '../../calendar/context'
import { whenLabel } from '../../calendar/format'
import { useCareer } from '../../career/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { EVENT_META, eventTitle, isUpcoming, sortEvents } from '../../lib/events'
import { cn } from '../../lib/format'
import { resumeStatus, type ResumeLang } from '../../lib/resumes'
import { CHECKLIST } from '../../lib/studio'
import { Button } from '../ui/Button'
import { ApplicationDates, type ApplicationDatesValue } from '../ApplicationDates'
import { useJobDates } from '../../hooks/useJobDates'
import { useState } from 'react'
import { Icon } from '../ui/Icon'
import { Group } from '../ui/Sheet'
import { ResumeStatusTag } from '../resume/StateTag'
import type { StudioCtx } from './types'
import { ApplicationInterviews } from '../interview/ApplicationInterviews'

export function OverviewStep({ ctx }: { ctx: StudioCtx }) {
  const { t, lang, locale } = useI18n()
  const { library, facts } = useCareer()
  const { events, openEditor } = useCalendar()
  const { studio, setStudio, track, langs, perLang, job } = ctx
  const analysis = studio.jdAnalysis
  const recTrack = analysis ? library.tracks.find((x) => x.id === analysis.suggestedTrackId) : undefined
  const upcoming = sortEvents(events.filter((e) => e.jobId === job.id && isUpcoming(e))).slice(0, 4)
  const syncDates = useJobDates()
  const [calendar, setCalendar] = useState<ApplicationDatesValue['calendar']>(() => ({
    deadline: !job.applicationDeadline || !!job.dateEvents?.deadline,
    offer: !job.offerDeadline || !!job.dateEvents?.offer,
  }))
  const dates: ApplicationDatesValue = {
    nextAction: job.nextAction ?? '',
    followUpDate: job.followUpDate ?? '',
    applicationDeadline: job.applicationDeadline ?? '',
    offerDeadline: job.offerDeadline ?? '',
    calendar,
  }
  const changeDates = (v: ApplicationDatesValue) => {
    const fields = { nextAction: v.nextAction || undefined, followUpDate: v.followUpDate || undefined, applicationDeadline: v.applicationDeadline || undefined, offerDeadline: v.offerDeadline || undefined }
    ctx.updateJob(fields)
    setCalendar(v.calendar)
    const datesChanged = v.followUpDate !== dates.followUpDate || v.applicationDeadline !== dates.applicationDeadline || v.offerDeadline !== dates.offerDeadline || v.calendar.deadline !== calendar.deadline || v.calendar.offer !== calendar.offer
    if (datesChanged) void syncDates({ ...job, ...fields }, { ...fields, calendar: v.calendar }).then((dateEvents) => ctx.updateJob({ dateEvents }))
  }

  return (
    <div className="flex flex-col gap-6">
      <Group title={t('st.track')} footer={analysis ? analysis.trackReason : t('st.analysisFirst')}>
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <select
            aria-label={t('st.track')}
            value={track?.id ?? ''}
            onChange={(e) => setStudio((s) => ({ ...s, trackId: e.target.value, trackSet: true, baseResumeId: '', tailoredResumeId: '', baseIds: {}, tailoredIds: {} }))}
            className="min-w-0 flex-1 rounded-lg bg-black/[0.05] px-2.5 py-2 text-[14px] text-ink focus:outline-none"
          >
            {!track && <option value="">—</option>}
            {library.tracks.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          {recTrack && (
            <span className="text-[12.5px] text-ink-2">
              {t('st.recTrack', { name: recTrack.name })}
              {recTrack.id !== track?.id && (
                <button
                  type="button"
                  onClick={() => setStudio((s) => ({ ...s, trackId: recTrack.id, trackSet: true, baseResumeId: '', tailoredResumeId: '', baseIds: {}, tailoredIds: {} }))}
                  className="ml-2 font-medium text-[#0071e3]"
                >
                  {t('st.useRec')}
                </button>
              )}
            </span>
          )}
        </div>
      </Group>

      {langs.length === 0 ? (
        <Group title={t('st.base')}>
          <p className="px-4 py-3 text-[13px] text-ink-3">{t('st.langUndecided')}</p>
        </Group>
      ) : (
        langs.map((l) => {
          const { bases, base } = perLang[l]
          const langName = t(`d.lang.${l}` as MessageKey)
          return (
            <Group key={l} title={langs.length > 1 ? `${t('st.base')} · ${langName}` : t('st.base')}>
              {bases.length === 0 ? (
                <MissingBase lang={l} track={track?.name} onCreate={ctx.onOpenLibrary} />
              ) : (
                bases.map((r) => (
                  <label key={r.id} className="flex cursor-pointer items-center gap-3 border-b border-black/[0.05] px-4 py-2.5 last:border-0">
                    <input
                      type="radio"
                      name={`base-resume-${l}`}
                      checked={base?.id === r.id}
                      onChange={() => setStudio((s) => ({ ...s, baseIds: { ...s.baseIds, [l]: r.id }, checklist: { ...s.checklist, resume_selected: true } }))}
                      className="accent-[#1d1d1f]"
                    />
                    <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{r.name}</span>
                    <ResumeStatusTag status={resumeStatus(r, facts)} />
                  </label>
                ))
              )}
            </Group>
          )
        })
      )}

      <ApplicationDates id={`studio-${job.id}`} value={dates} onChange={changeDates} />

      <ApplicationInterviews job={job} />

      <Group title={t('st.checklist')}>
        <div className="flex flex-wrap gap-1.5 p-3">
          {CHECKLIST.map((k) => {
            const on = !!studio.checklist[k]
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => setStudio((s) => ({ ...s, checklist: { ...s.checklist, [k]: !on } }))}
                className={cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors', on ? 'bg-ink text-white' : 'bg-black/[0.045] text-ink-2 hover:text-ink')}
              >
                {on && <Icon name="check" className="size-3" />}
                {t(`ck.${k}` as MessageKey)}
              </button>
            )
          })}
        </div>
      </Group>

      <Group title={t('st.events')}>
        {upcoming.length === 0 ? (
          <p className="px-4 py-3 text-[13px] text-ink-3">{t('st.noEvents')}</p>
        ) : (
          upcoming.map((e) => (
            <button key={e.id} type="button" onClick={() => openEditor({ event: e })} className="flex w-full items-center gap-3 border-b border-black/[0.05] px-4 py-2.5 text-left last:border-0 hover:bg-black/[0.02]">
              <Icon name={EVENT_META[e.type].icon} className="size-4 text-ink-3" />
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{eventTitle(e, lang)}</span>
              <span className="text-[12px] text-ink-3">{whenLabel(e, t, locale)}</span>
            </button>
          ))
        )}
        <button
          type="button"
          onClick={() => openEditor({ draft: { jobId: job.id, company: job.company, role: job.role, market: job.market } })}
          className="w-full px-4 py-2.5 text-left text-[13px] font-medium text-[#0071e3]"
        >
          + {t('job.addEvent')}
        </button>
      </Group>
    </div>
  )
}

/** Says which base résumé is missing, with a button to go and create it. */
export function MissingBase({ lang, track, onCreate }: { lang: ResumeLang; track: string | undefined; onCreate: () => void }) {
  const { t } = useI18n()
  const langName = t(`d.lang.${lang}` as MessageKey)
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="flex min-w-0 flex-1 items-center gap-2 text-[13px] text-[#a2524b]">
        <Icon name="warning" className="size-4 shrink-0" />
        {track ? t('st.missingBase', { lang: langName, track }) : t('st.missingBaseNoTrack', { lang: langName })}
      </span>
      <Button variant="primary" icon="plus" onClick={onCreate}>
        {t('st.createBaseLang', { lang: langName })}
      </Button>
    </div>
  )
}
