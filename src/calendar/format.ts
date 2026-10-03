import type { TFunction } from '../i18n/context'
import { addDays, eventStart, sameDay, type CalendarEvent } from '../lib/events'

/** "Today" or "Tomorrow"; empty for any other day. */
export function relativeDay(d: Date, t: TFunction, now = new Date()): string {
  if (sameDay(d, now)) return t('date.today')
  if (sameDay(d, addDays(now, 1))) return t('date.tomorrow')
  return ''
}

/** "Today", "Tomorrow" or "Mon, 6 Oct". */
export function dayLabel(d: Date, t: TFunction, locale: string, now = new Date()): string {
  if (sameDay(d, now)) return t('date.today')
  if (sameDay(d, addDays(now, 1))) return t('date.tomorrow')
  return new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(d)
}

/** "Today · 14:00", "Mon, 6 Oct · All day". */
export function whenLabel(e: CalendarEvent, t: TFunction, locale: string): string {
  return `${dayLabel(eventStart(e), t, locale)} · ${e.time || t('cal.allDay')}`
}
