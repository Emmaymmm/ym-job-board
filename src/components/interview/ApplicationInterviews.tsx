import { useCalendar } from '../../calendar/context'
import { useI18n } from '../../i18n/context'
import type { MessageKey } from '../../i18n/en'
import { useInterviews } from '../../interview/context'
import { isPast, scheduleOf } from '../../lib/interviews'
import type { Job } from '../../types/job'
import { Icon } from '../ui/Icon'
import { Group } from '../ui/Sheet'
import { whenText } from './format'

/** Inside an application: upcoming and past interviews, open the workspace, or add one (never automatically). */
export function ApplicationInterviews({ job, onNavigate }: { job: Job; onNavigate?: () => void }) {
  const { t, locale } = useI18n()
  const { events } = useCalendar()
  const api = useInterviews()
  const mine = api.interviews
    .filter((i) => i.applicationId === job.id)
    .map((iv) => ({ iv, s: scheduleOf(iv, events) }))
    .sort((a, b) => `${a.s.date}${a.s.time}`.localeCompare(`${b.s.date}${b.s.time}`))
  const upcoming = mine.filter(({ iv, s }) => !isPast(s) && iv.status !== 'cancelled' && iv.status !== 'reviewed' && iv.status !== 'completed')
  const past = mine.filter((x) => !upcoming.includes(x))
  const open = (id: string) => {
    onNavigate?.()
    api.openInterview(id)
  }
  const row = 'flex min-h-11 w-full items-center gap-3 border-b border-black/[0.06] px-4 py-2 text-left last:border-0 hover:bg-black/[0.025]'
  const item = ({ iv, s }: (typeof mine)[number], label: string) => (
    <button key={iv.id} type="button" onClick={() => open(iv.id)} className={row}>
      <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-[#f5f5f7] text-ink-2">
        <Icon name="chat" className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11.5px] text-ink-3">{label}</span>
        <span className="block truncate text-[14px] text-ink">{[iv.round, t(`ivt.${iv.interviewType}` as MessageKey)].filter(Boolean).join(' · ')}</span>
        <span className="block text-[12px] text-ink-2">
          {whenText(s, t, locale)} · {t(`ivst.${iv.status}` as MessageKey)}
        </span>
      </span>
      <span className="text-[12.5px] font-medium text-[#0071e3]">{t('iv.openWorkspace')}</span>
    </button>
  )
  return (
    <Group title={t('iv.groupTitle')} footer={mine.length === 0 && job.status === 'interviewing' ? t('iv.groupHint') : undefined}>
      {upcoming.map((x) => item(x, t('iv.upcoming')))}
      {past.map((x) => item(x, t('iv.past')))}
      <button type="button" onClick={() => api.openCreate({ applicationId: job.id })} className={`${row} text-[14px] text-[#0071e3]`}>
        <Icon name="plus" className="size-4" />
        <span className="flex-1">{t('iv.add')}</span>
      </button>
    </Group>
  )
}
