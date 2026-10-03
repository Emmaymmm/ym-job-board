import { useCalendar } from '../calendar/context'
import { whenLabel } from '../calendar/format'
import { useI18n } from '../i18n/context'
import { EVENT_META, isUpcoming, sortEvents } from '../lib/events'
import type { Job } from '../types/job'
import { Icon } from './ui/Icon'
import { Group } from './ui/Sheet'

/** Next event, Add Event and View in Calendar, inside an application's sheet. */
export function JobCalendarGroup({ job, onViewInCalendar }: { job: Job; onViewInCalendar: (jobId: string) => void }) {
  const { t, lang, locale } = useI18n()
  const { events, openEditor } = useCalendar()
  const mine = sortEvents(events.filter((e) => e.jobId === job.id))
  const next = mine.find((e) => isUpcoming(e))

  const row = 'flex min-h-11 w-full items-center gap-3 border-b border-black/[0.06] px-4 text-left transition-colors last:border-0 hover:bg-black/[0.025]'
  return (
    <Group title={t('job.calendar')} footer={mine.length > 1 ? t('job.eventCount', { n: mine.length }) : undefined}>
      {next ? (
        <button type="button" onClick={() => openEditor({ event: next })} className={row}>
          <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[#f5f5f7] text-ink-2">
            <Icon name={EVENT_META[next.type].icon} className="size-4" />
          </span>
          <span className="min-w-0 flex-1 py-2">
            <span className="block text-[11.5px] text-ink-3">{t('job.nextEvent')}</span>
            <span className="block truncate text-[14px] text-ink">{next.title.trim() || EVENT_META[next.type].label[lang]}</span>
            <span className="block text-[12px] text-ink-2">{whenLabel(next, t, locale)}</span>
          </span>
          <Icon name="chevronRight" className="size-4 text-ink-3" />
        </button>
      ) : (
        <div className={row.replace('hover:bg-black/[0.025]', '')}>
          <span className="text-[13px] text-ink-3">{t('job.noEvent')}</span>
        </div>
      )}
      <button
        type="button"
        onClick={() => openEditor({ draft: { jobId: job.id, company: job.company, role: job.role, market: job.market } })}
        className={`${row} text-[14px] text-[#0071e3]`}
      >
        <Icon name="plus" className="size-4" />
        <span className="flex-1">{t('job.addEvent')}</span>
      </button>
      <button type="button" onClick={() => onViewInCalendar(job.id)} className={`${row} text-[14px] text-[#0071e3]`}>
        <Icon name="calendar" className="size-4" />
        <span className="flex-1">{t('job.viewCalendar')}</span>
      </button>
    </Group>
  )
}
