import type { TFunction } from '../i18n/context'

export const cn = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(' ')

export function todayISO(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Parse `YYYY-MM-DD` as a local date (not UTC midnight). */
function parseISODate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

/** "Today", "Yesterday", "5d ago", or a short date in the user's locale. */
export function formatRelativeDate(iso: string, t: TFunction, locale: string): string {
  const date = parseISODate(iso)
  if (!date) return ''
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const days = Math.round((start.getTime() - date.getTime()) / 86_400_000)
  if (days === 0) return t('date.today')
  if (days === 1) return t('date.yesterday')
  if (days > 1 && days < 7) return t('date.daysAgo', { n: days })
  return date.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === start.getFullYear() ? undefined : 'numeric',
  })
}

export function normalizeUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** Lower-case "Today"/"Yesterday" for use mid-sentence ("Analyzed today"); leaves dates alone. */
export const midSentence = (when: string) => (/^(Today|Yesterday)$/.test(when) ? when.toLowerCase() : when)
