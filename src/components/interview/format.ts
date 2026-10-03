import type { TFunction } from '../../i18n/context'
import { dayLabel } from '../../calendar/format'
import { parseDate } from '../../lib/events'

/** "Oct 18" / "10月18日". */
export const formatDateLabel = (iso: string, locale: string) => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(parseDate(iso))

/** "Sat, Oct 18 · 10:30", "Tomorrow · 10:30", or "No date yet". */
export function whenText(s: { date: string; time: string }, t: TFunction, locale: string): string {
  if (!s.date) return t('iv.noDate')
  return `${dayLabel(parseDate(s.date), t, locale)}${s.time ? ` · ${s.time}` : ''}`
}
