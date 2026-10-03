// iCalendar (.ics) export — opens in Apple Calendar, Outlook and Google Calendar.
import type { Lang } from '../i18n/context'
import { EVENT_META, eventEnd, eventStart, eventTitle, parseDate, type CalendarEvent } from './events'

const pad = (n: number) => String(n).padStart(2, '0')
const utc = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
const day = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`

const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Lines longer than 75 octets must be folded; folding by code points keeps multi-byte characters intact. */
function fold(line: string): string {
  const chars = [...line]
  const out: string[] = []
  let current = ''
  let bytes = 0
  for (const ch of chars) {
    const size = new TextEncoder().encode(ch).length
    if (bytes + size > (out.length ? 74 : 75)) {
      out.push(current)
      current = ''
      bytes = 0
    }
    current += ch
    bytes += size
  }
  out.push(current)
  return out.join('\r\n ')
}

/** Shared by .ics export and Google Calendar: what the event is about. */
export function eventDescription(e: CalendarEvent, lang: Lang): string {
  return [
    EVENT_META[e.type].label[lang],
    [e.company, e.role].filter(Boolean).join(' — '),
    e.meetingLink,
    e.notes,
  ]
    .filter(Boolean)
    .join('\n')
}

function vevent(e: CalendarEvent, lang: Lang): string[] {
  const lines = ['BEGIN:VEVENT', `UID:${e.id}@ym-job-board`, `DTSTAMP:${utc(new Date())}`]
  if (e.time) {
    lines.push(`DTSTART:${utc(eventStart(e))}`, `DTEND:${utc(eventEnd(e))}`)
  } else {
    lines.push(`DTSTART;VALUE=DATE:${day(parseDate(e.date))}`, `DTEND;VALUE=DATE:${day(eventEnd(e))}`)
  }
  lines.push(`SUMMARY:${escape(eventTitle(e, lang))}`, `DESCRIPTION:${escape(eventDescription(e, lang))}`)
  if (e.meetingLink) lines.push(`URL:${e.meetingLink}`, `LOCATION:${escape(e.meetingLink)}`)
  // Remind 30 minutes before timed events, and at 9am the day before all-day ones.
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(eventTitle(e, lang))}`, `TRIGGER:${e.time ? '-PT30M' : '-PT15H'}`, 'END:VALARM')
  lines.push('END:VEVENT')
  return lines
}

export function buildICS(events: CalendarEvent[], lang: Lang): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YM Job Board//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events.flatMap((e) => vevent(e, lang)), 'END:VCALENDAR']
  return lines.map(fold).join('\r\n') + '\r\n'
}

export function downloadICS(events: CalendarEvent[], lang: Lang, fileName: string) {
  const url = URL.createObjectURL(new Blob([buildICS(events, lang)], { type: 'text/calendar;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName })
  a.click()
  URL.revokeObjectURL(url)
}
