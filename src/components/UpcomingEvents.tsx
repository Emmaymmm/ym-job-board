import { useMemo } from 'react'
import { useCalendar } from '../calendar/context'
import { whenLabel } from '../calendar/format'
import { useI18n } from '../i18n/context'
import { EVENT_META, eventTitle, isUpcoming, sortEvents } from '../lib/events'
import { useMarket } from '../market/context'
import { Icon } from './ui/Icon'

/** Dashboard strip of the next events in the active market. */
/** `doneGoalIds`: milestones of completed or archived goals stay on the Calendar but aren't "upcoming". */
export function UpcomingEvents({ onOpenCalendar, doneGoalIds = new Set<string>() }: { onOpenCalendar: () => void; doneGoalIds?: Set<string> }) {
  const { t, lang, locale } = useI18n()
  const { market } = useMarket()
  const { events, openEditor } = useCalendar()
  const upcoming = useMemo(() => sortEvents(events.filter((e) => e.market === market && isUpcoming(e) && !doneGoalIds.has(e.goalId))).slice(0, 8), [events, market, doneGoalIds])

  return (
    <section className="px-4 pb-7 sm:px-8" aria-labelledby="upcoming-title">
      <div className="mb-3 flex items-center gap-3">
        <h2 id="upcoming-title" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          {t('upcoming.title')}
        </h2>
        <button type="button" onClick={() => openEditor({ draft: { market } })} className="text-[12.5px] font-medium text-[#0071e3] hover:underline">
          {t('upcoming.add')}
        </button>
        <button type="button" onClick={onOpenCalendar} className="ml-auto flex items-center gap-0.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          {t('upcoming.viewAll')}
          <Icon name="chevronRight" className="size-3.5" />
        </button>
      </div>
      {upcoming.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-black/[0.08] px-4 py-4 text-[13px] text-ink-3">{t('upcoming.empty')}</p>
      ) : (
        <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1">
          {upcoming.map((e) => {
            const meta = EVENT_META[e.type]
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => openEditor({ event: e })}
                className="animate-rise flex w-60 shrink-0 snap-start flex-col rounded-2xl border border-black/[0.04] bg-white p-3.5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.08)]"
              >
                <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-3">
                  <Icon name={meta.icon} className="size-3.5" />
                  {meta.label[lang]}
                </span>
                <span className="mt-1.5 truncate text-[14px] font-semibold text-ink">{eventTitle(e, lang)}</span>
                {e.role && <span className="truncate text-[12.5px] text-ink-2">{e.role}</span>}
                <span className="mt-2 text-[12px] font-medium text-ink">{whenLabel(e, t, locale)}</span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
