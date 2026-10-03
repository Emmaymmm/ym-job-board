import { useMemo, useState } from 'react'
import { useCalendar } from '../calendar/context'
import { dayLabel, relativeDay } from '../calendar/format'
import { Button } from '../components/ui/Button'
import { Icon } from '../components/ui/Icon'
import { Segmented } from '../components/ui/Segmented'
import { usePersistentState } from '../hooks/usePersistentState'
import { useI18n } from '../i18n/context'
import type { MessageKey } from '../i18n/en'
import {
  addDays,
  addMonths,
  EVENT_META,
  eventStart,
  eventTitle,
  isoDate,
  isUpcoming,
  matchesType,
  parseDate,
  sameDay,
  sortEvents,
  startOfWeek,
  type CalendarEvent,
  type TypeFilter,
} from '../lib/events'
import { cn } from '../lib/format'
import { MARKET_IDS, MARKETS, type Market } from '../lib/markets'
import { CALENDAR_VIEW_KEY } from '../lib/storage'
import { useMarket } from '../market/context'

type View = 'month' | 'week' | 'agenda'
type MarketFilter = Market | 'both'

const parseView = (raw: unknown): View => (raw === 'week' || raw === 'agenda' ? raw : 'month')
const TYPE_FILTER_IDS: TypeFilter[] = ['all', 'interview', 'followup', 'deadline', 'assessment']

export interface CalendarFocus {
  jobId: string
  label: string
  /** Date to open on (the job's next event). */
  date: string
}

interface CalendarPageProps {
  focus: CalendarFocus | null
  onClearFocus: () => void
}

export function CalendarPage({ focus, onClearFocus }: CalendarPageProps) {
  const { t, lang, locale } = useI18n()
  const { market } = useMarket()
  const { events, openEditor } = useCalendar()
  const [view, setView] = usePersistentState(CALENDAR_VIEW_KEY, parseView)
  const [cursor, setCursor] = useState(() => (focus?.date ? parseDate(focus.date) : new Date()))
  const [selected, setSelected] = useState(() => (focus?.date ? parseDate(focus.date) : new Date()))
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [showPast, setShowPast] = useState(false)

  // The market filter follows the header switch until changed here.
  const [marketChoice, setMarketChoice] = useState<{ forMarket: Market; value: MarketFilter }>({ forMarket: market, value: market })
  const marketFilter = marketChoice.forMarket === market ? marketChoice.value : market
  const both = marketFilter === 'both'

  const visible = useMemo(
    () =>
      sortEvents(
        events.filter(
          (e) => (both || e.market === marketFilter) && matchesType(e, typeFilter) && (!focus?.jobId || e.jobId === focus.jobId),
        ),
      ),
    [events, both, marketFilter, typeFilter, focus],
  )
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const e of visible) map.set(e.date, [...(map.get(e.date) ?? []), e])
    return map
  }, [visible])

  const step = (dir: -1 | 1) => setCursor((c) => (view === 'month' ? addMonths(c, dir) : addDays(c, dir * 7)))
  const goToday = () => {
    setCursor(new Date())
    setSelected(new Date())
  }
  const newEvent = (date?: Date) => openEditor({ draft: { date: isoDate(date ?? selected), market: both ? market : marketFilter } })

  const title =
    view === 'month'
      ? new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(cursor)
      : view === 'week'
        ? new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' }).formatRange(startOfWeek(cursor), addDays(startOfWeek(cursor), 6))
        : t('upcoming.title')

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-8 pb-24 sm:px-8">
      <p className="text-[13px] font-medium text-ink-3">
        {t('cal.eyebrow')} · {both ? MARKET_IDS.map((m) => MARKETS[m].label[lang]).join(' + ') : MARKETS[marketFilter].label[lang]}
      </p>
      <div className="mt-0.5 flex flex-wrap items-center gap-3">
        <h2 className="text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">{title}</h2>
        <div className="ml-auto flex items-center gap-2">
          <Segmented
            label={t('cal.view')}
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: 'month', label: t('cal.month') },
              { value: 'week', label: t('cal.week') },
              { value: 'agenda', label: t('cal.agenda') },
            ]}
          />
          <Button variant="primary" icon="plus" onClick={() => newEvent()}>
            {t('cal.newEvent')}
          </Button>
        </div>
      </div>

      {/* Filters and navigation */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t('cal.typeFilter')} className="flex flex-wrap gap-1.5">
          {TYPE_FILTER_IDS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={typeFilter === f}
              onClick={() => setTypeFilter(f)}
              className={cn(
                'h-8 rounded-full px-3.5 text-[12.5px] font-medium transition-all duration-200',
                typeFilter === f ? 'bg-ink text-white' : 'bg-white text-ink-2 shadow-[0_0_0_1px_rgba(0,0,0,0.08)] hover:text-ink',
              )}
            >
              {t(`cal.filter.${f}` as MessageKey)}
            </button>
          ))}
        </div>
        <Segmented<MarketFilter>
          label={t('header.market')}
          size="sm"
          value={marketFilter}
          onChange={(value) => setMarketChoice({ forMarket: market, value })}
          options={[...MARKET_IDS.map((m) => ({ value: m as MarketFilter, label: MARKETS[m].label[lang] })), { value: 'both', label: t('cal.bothMarkets') }]}
        />
        {view !== 'agenda' ? (
          <div className="ml-auto flex items-center gap-1">
            <button type="button" aria-label={t('cal.prev')} onClick={() => step(-1)} className="grid size-8 place-items-center rounded-full text-ink-2 hover:bg-black/[0.05] hover:text-ink">
              <Icon name="chevronLeft" className="size-4" />
            </button>
            <Button variant="ghost" className="h-8 px-3" onClick={goToday}>
              {t('cal.today')}
            </Button>
            <button type="button" aria-label={t('cal.next')} onClick={() => step(1)} className="grid size-8 place-items-center rounded-full text-ink-2 hover:bg-black/[0.05] hover:text-ink">
              <Icon name="chevronRight" className="size-4" />
            </button>
          </div>
        ) : (
          <Button variant="ghost" className="ml-auto h-8 px-3" onClick={() => setShowPast((v) => !v)}>
            {showPast ? t('cal.hidePast') : t('cal.showPast')}
          </Button>
        )}
      </div>

      {focus?.jobId && (
        <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-black/[0.05] py-1 pr-1 pl-3 text-[12.5px] text-ink">
          {t('cal.forJob', { name: focus.label })}
          <button type="button" onClick={onClearFocus} className="rounded-full bg-white px-2.5 py-0.5 font-medium text-ink-2 shadow-[0_0_0_1px_rgba(0,0,0,0.06)] hover:text-ink">
            {t('cal.clearJob')}
          </button>
        </div>
      )}

      <div className="mt-5">
        {view === 'month' && (
          <MonthView cursor={cursor} selected={selected} onSelect={setSelected} byDay={byDay} showMarket={both} onAdd={newEvent} />
        )}
        {view === 'week' && <WeekView cursor={cursor} byDay={byDay} showMarket={both} onAdd={newEvent} />}
        {view === 'agenda' && <AgendaView events={showPast ? visible : visible.filter((e) => isUpcoming(e))} showMarket={both} />}
      </div>
    </div>
  )
}

/** One event as a compact row. */
function EventItem({ event, showMarket, compact }: { event: CalendarEvent; showMarket: boolean; compact?: boolean }) {
  const { t, lang } = useI18n()
  const { openEditor } = useCalendar()
  const meta = EVENT_META[event.type]
  const past = !isUpcoming(event)
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        openEditor({ event })
      }}
      className={cn(
        'flex w-full items-start gap-2.5 rounded-xl bg-white text-left shadow-[0_0_0_1px_rgba(0,0,0,0.05)] transition-all duration-200 hover:shadow-[0_4px_14px_-4px_rgba(0,0,0,0.12)]',
        compact ? 'p-2' : 'p-3',
        past && 'opacity-55',
      )}
    >
      <span className={cn('grid shrink-0 place-items-center rounded-lg bg-[#f5f5f7] text-ink-2', compact ? 'size-6' : 'size-8')}>
        <Icon name={meta.icon} className={compact ? 'size-3' : 'size-4'} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate font-medium text-ink', compact ? 'text-[12px]' : 'text-[14px]')}>{eventTitle(event, lang)}</span>
        <span className={cn('block truncate text-ink-3', compact ? 'text-[11px]' : 'text-[12px]')}>
          {[event.time || t('cal.allDay'), !compact && event.role, showMarket && MARKETS[event.market].label[lang]].filter(Boolean).join(' · ')}
        </span>
      </span>
    </button>
  )
}

/** Today's date, fixed for the life of the component (the page re-mounts on navigation). */
function useToday() {
  const [today] = useState(() => new Date())
  return today
}

function useWeekdays() {
  const { locale } = useI18n()
  const monday = startOfWeek(useToday())
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' })
  return Array.from({ length: 7 }, (_, i) => fmt.format(addDays(monday, i)))
}

interface MonthViewProps {
  cursor: Date
  selected: Date
  onSelect: (d: Date) => void
  byDay: Map<string, CalendarEvent[]>
  showMarket: boolean
  onAdd: (d: Date) => void
}

function MonthView({ cursor, selected, onSelect, byDay, showMarket, onAdd }: MonthViewProps) {
  const { t, lang, locale } = useI18n()
  const weekdays = useWeekdays()
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const start = startOfWeek(first)
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const today = useToday()
  const selectedEvents = byDay.get(isoDate(selected)) ?? []

  return (
    <>
      <div className="overflow-hidden rounded-3xl border border-black/[0.04] bg-white/80 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="grid grid-cols-7 border-b border-black/[0.05]">
          {weekdays.map((d) => (
            <div key={d} className="py-2.5 text-center text-[11.5px] font-medium text-ink-3">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d, i) => {
            const items = byDay.get(isoDate(d)) ?? []
            const inMonth = d.getMonth() === cursor.getMonth()
            const isSelected = sameDay(d, selected)
            return (
              <div
                key={i}
                role="button"
                tabIndex={0}
                aria-label={new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(d)}
                aria-pressed={isSelected}
                onClick={() => onSelect(d)}
                onDoubleClick={() => onAdd(d)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(d)}
                className={cn(
                  'flex min-h-[92px] cursor-pointer flex-col gap-1 border-black/[0.05] p-1.5 transition-colors sm:min-h-[112px]',
                  i % 7 !== 6 && 'border-r',
                  i < 35 && 'border-b',
                  isSelected ? 'bg-black/[0.035]' : 'hover:bg-black/[0.02]',
                )}
              >
                <span
                  className={cn(
                    'grid size-6 place-items-center self-end rounded-full text-[12px] tabular-nums',
                    sameDay(d, today) ? 'bg-ink font-semibold text-white' : inMonth ? 'text-ink' : 'text-ink-3/50',
                  )}
                >
                  {d.getDate()}
                </span>
                {items.slice(0, 3).map((e) => (
                  <span key={e.id} className={cn('flex items-center gap-1 truncate rounded-md bg-[#f5f5f7] px-1.5 py-0.5 text-[11px] text-ink', !isUpcoming(e) && 'opacity-55')}>
                    <Icon name={EVENT_META[e.type].icon} className="size-2.5 shrink-0 text-ink-3" />
                    <span className="truncate max-sm:hidden">
                      {e.time && <span className="text-ink-3 tabular-nums">{e.time} </span>}
                      {eventTitle(e, lang)}
                    </span>
                  </span>
                ))}
                {items.length > 3 && <span className="px-1.5 text-[10.5px] text-ink-3">{t('cal.more', { n: items.length - 3 })}</span>}
              </div>
            )
          })}
        </div>
      </div>

      {/* Selected day, like iOS Calendar */}
      <div className="mt-6">
        <div className="mb-3 flex items-center gap-3">
          <h3 className="text-[15px] font-semibold text-ink">{dayLabel(selected, t, locale)}</h3>
          <button type="button" onClick={() => onAdd(selected)} className="text-[12.5px] font-medium text-[#0071e3] hover:underline">
            {t('upcoming.add')}
          </button>
        </div>
        {selectedEvents.length ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {selectedEvents.map((e) => (
              <EventItem key={e.id} event={e} showMarket={showMarket} />
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-ink-3">{t('cal.noEvents')}</p>
        )}
      </div>
    </>
  )
}

function WeekView({ cursor, byDay, showMarket, onAdd }: { cursor: Date; byDay: Map<string, CalendarEvent[]>; showMarket: boolean; onAdd: (d: Date) => void }) {
  const { locale } = useI18n()
  const start = startOfWeek(cursor)
  const today = useToday()
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' })
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="grid min-w-[760px] grid-cols-7 gap-2">
        {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => {
          const items = byDay.get(isoDate(d)) ?? []
          return (
            <div key={isoDate(d)} className="flex min-h-[260px] flex-col rounded-2xl bg-black/[0.025] p-1.5">
              <button type="button" onClick={() => onAdd(d)} className="group mb-1.5 flex items-center justify-between rounded-xl px-2 py-1.5 hover:bg-black/[0.03]">
                <span className="text-[11.5px] font-medium text-ink-3">{fmt.format(d)}</span>
                <span className={cn('grid size-7 place-items-center rounded-full text-[13px] font-semibold tabular-nums', sameDay(d, today) ? 'bg-ink text-white' : 'text-ink')}>
                  {d.getDate()}
                </span>
              </button>
              <div className="flex flex-col gap-1.5">
                {items.map((e) => (
                  <EventItem key={e.id} event={e} showMarket={showMarket} compact />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function AgendaView({ events, showMarket }: { events: CalendarEvent[]; showMarket: boolean }) {
  const { t, locale } = useI18n()
  const groups = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const e of events) map.set(e.date, [...(map.get(e.date) ?? []), e])
    return [...map.entries()]
  }, [events])

  if (!groups.length) {
    return <p className="rounded-3xl border border-dashed border-black/[0.08] px-4 py-10 text-center text-[13px] text-ink-3">{t('cal.noUpcoming')}</p>
  }
  return (
    <div className="flex flex-col gap-6">
      {groups.map(([date, items]) => (
        <section key={date}>
          <h3 className="mb-2 text-[13px] font-semibold text-ink">
            {new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric' }).format(parseDate(date))}
            {relativeDay(eventStart(items[0]), t) && <span className="ml-2 font-normal text-ink-3">{relativeDay(eventStart(items[0]), t)}</span>}
          </h3>
          <div className="flex flex-col gap-2">
            {items.map((e) => (
              <EventItem key={e.id} event={e} showMarket={showMarket} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
