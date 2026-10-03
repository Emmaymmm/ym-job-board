import { useCalendar } from '../../calendar/context'
import { useI18n } from '../../i18n/context'
import { useInterviews } from '../../interview/context'
import { isPast, needsReview, scheduleOf } from '../../lib/interviews'
import { useMarket } from '../../market/context'
import { Icon } from '../ui/Icon'
import { whenText } from './format'

/** Dashboard: a compact line of upcoming interviews and ones that need a review. Hidden until there are interviews. */
export function InterviewsSummary({ onViewAll }: { onViewAll: () => void }) {
  const { t, locale } = useI18n()
  const { market } = useMarket()
  const { events } = useCalendar()
  const api = useInterviews()
  const rows = api.interviews.filter((i) => i.market === market && i.status !== 'cancelled').map((iv) => ({ iv, s: scheduleOf(iv, events) }))
  const upcoming = rows.filter(({ iv, s }) => !isPast(s) && iv.status !== 'completed' && iv.status !== 'reviewed').sort((a, b) => `${a.s.date || '9999'}${a.s.time}`.localeCompare(`${b.s.date || '9999'}${b.s.time}`))
  const review = rows.filter(({ iv, s }) => needsReview(iv, isPast(s)))
  if (!upcoming.length && !review.length) return null
  const chip = ({ iv, s }: (typeof rows)[number], hint: string) => (
    <button key={iv.id} type="button" onClick={() => api.openInterview(iv.id)} className="flex min-w-0 items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-left shadow-[0_0_0_1px_rgba(0,0,0,0.04)] hover:shadow-[0_4px_16px_-6px_rgba(0,0,0,0.1)]">
      <Icon name="chat" className="size-4 shrink-0 text-ink-3" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium text-ink">{iv.company}</span>
        <span className="block truncate text-[12px] text-ink-2">{hint || whenText(s, t, locale)}</span>
      </span>
    </button>
  )
  return (
    <section className="px-4 pb-7 sm:px-8" aria-labelledby="interviews-title">
      <div className="mb-3 flex items-center gap-3">
        <h2 id="interviews-title" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          {t('ivp.title')}
        </h2>
        <button type="button" onClick={onViewAll} className="ml-auto flex items-center gap-0.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          {t('g.viewAll')}
          <Icon name="chevronRight" className="size-3.5" />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {upcoming.length > 0 && (
          <div className="flex min-w-0 flex-col gap-2">
            <p className="text-[12px] font-medium text-ink-3">{t('ivp.upcoming')}</p>
            {upcoming.slice(0, 2).map((x) => chip(x, ''))}
          </div>
        )}
        {review.length > 0 && (
          <div className="flex min-w-0 flex-col gap-2">
            <p className="text-[12px] font-medium text-ink-3">{t('ivp.needReview')}</p>
            {review.slice(0, 2).map((x) => chip(x, x.iv.transcriptId ? t('iv.transcriptUploaded') : t('iv.addTranscriptHint')))}
          </div>
        )}
      </div>
    </section>
  )
}
