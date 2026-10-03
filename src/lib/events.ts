// Calendar events linked to applications. Times are stored as local wall-clock
// date + time (no timezone), which is how people think about interviews.
import type { Lang } from '../i18n/context'
import type { IconName } from '../components/ui/Icon'
import { isMarket, type Market } from './markets'

export type EventType = 'deadline' | 'followup' | 'assessment' | 'call' | 'interview' | 'offer' | 'networking' | 'fair' | 'milestone'

export interface EventTypeMeta {
  id: EventType
  label: Record<Lang, string>
  icon: IconName
  /** Default length in minutes for timed events. */
  duration: number
  /** Whether a new event of this type starts as all-day. */
  allDay: boolean
}

export const EVENT_TYPES: readonly EventTypeMeta[] = [
  { id: 'deadline', label: { en: 'Application Deadline', zh: '投递截止' }, icon: 'flag', duration: 60, allDay: true },
  { id: 'followup', label: { en: 'Follow-up', zh: '跟进提醒' }, icon: 'bell', duration: 15, allDay: true },
  { id: 'assessment', label: { en: 'Online Assessment', zh: '笔试测评' }, icon: 'clipboard', duration: 90, allDay: false },
  { id: 'call', label: { en: 'Recruiter Call', zh: 'HR 电话' }, icon: 'phone', duration: 30, allDay: false },
  { id: 'interview', label: { en: 'Interview', zh: '面试' }, icon: 'chat', duration: 60, allDay: false },
  { id: 'offer', label: { en: 'Offer Deadline', zh: 'Offer 截止' }, icon: 'star', duration: 60, allDay: true },
  { id: 'networking', label: { en: 'Networking Event', zh: '社交活动' }, icon: 'users', duration: 90, allDay: false },
  { id: 'fair', label: { en: 'Career Fair', zh: '招聘会' }, icon: 'building', duration: 180, allDay: false },
  { id: 'milestone', label: { en: 'Goal Milestone', zh: '目标里程碑' }, icon: 'target', duration: 60, allDay: true },
]

export const EVENT_META = Object.fromEntries(EVENT_TYPES.map((t) => [t.id, t])) as Record<EventType, EventTypeMeta>
const isEventType = (v: unknown): v is EventType => typeof v === 'string' && v in EVENT_META

/** Calendar filter groups; "all" shows every type. */
export type TypeFilter = 'all' | 'interview' | 'followup' | 'deadline' | 'assessment'
export const TYPE_FILTERS: Record<Exclude<TypeFilter, 'all'>, EventType[]> = {
  interview: ['interview', 'call'],
  followup: ['followup'],
  deadline: ['deadline', 'offer', 'milestone'],
  assessment: ['assessment'],
}

export interface CalendarEvent {
  id: string
  type: EventType
  /** Optional; when empty the event is shown as "<type> · <company>". */
  title: string
  /** Local date, `YYYY-MM-DD`. */
  date: string
  /** Local time `HH:mm`; empty for an all-day event. */
  time: string
  /** Minutes, for timed events. */
  duration: number
  /** Linked application, if any. Company and role are copied so the event survives the job being deleted. */
  jobId: string
  company: string
  role: string
  market: Market
  /** Set for a goal's deadline milestone; clicking it opens the goal. */
  goalId: string
  /** Set when the event belongs to an Interview Workspace; it opens from the event. */
  interviewId: string
  notes: string
  meetingLink: string
  /** Set once the event has been created in Google Calendar. */
  google: { calendarId: string; eventId: string } | null
  createdAt: number
  updatedAt: number
}

export type EventInput = Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt'>

const str = (v: unknown) => (typeof v === 'string' ? v : '')

export function parseEvents(raw: unknown): CalendarEvent[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !isEventType(r.type) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return []
    const g = r.google
    return [
      {
        id: r.id,
        type: r.type,
        title: str(r.title),
        date: r.date,
        time: /^\d{2}:\d{2}$/.test(r.time) ? r.time : '',
        duration: typeof r.duration === 'number' && r.duration > 0 ? r.duration : EVENT_META[r.type as EventType].duration,
        jobId: str(r.jobId),
        company: str(r.company),
        role: str(r.role),
        market: isMarket(r.market) ? r.market : 'cn',
        goalId: str(r.goalId),
        interviewId: str(r.interviewId),
        notes: str(r.notes),
        meetingLink: str(r.meetingLink),
        google: g && typeof g.calendarId === 'string' && typeof g.eventId === 'string' ? { calendarId: g.calendarId, eventId: g.eventId } : null,
        createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
        updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
      } satisfies CalendarEvent,
    ]
  })
}

// --- Dates -------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1)
/** Weeks start on Monday, as in China and Malaysia. */
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7))
export const sameDay = (a: Date, b: Date) => isoDate(a) === isoDate(b)

/** When the event starts (midnight for all-day events). */
export function eventStart(e: Pick<CalendarEvent, 'date' | 'time'>): Date {
  const d = parseDate(e.date)
  if (e.time) {
    const [h, m] = e.time.split(':').map(Number)
    d.setHours(h, m)
  }
  return d
}

export const eventEnd = (e: Pick<CalendarEvent, 'date' | 'time' | 'duration'>) =>
  e.time ? new Date(eventStart(e).getTime() + e.duration * 60_000) : addDays(parseDate(e.date), 1)

export const sortEvents = (events: CalendarEvent[]) => [...events].sort((a, b) => eventStart(a).getTime() - eventStart(b).getTime() || a.time.localeCompare(b.time))

/** Events that haven't finished yet (all-day events count until the day ends). */
export const isUpcoming = (e: CalendarEvent, now = new Date()) => eventEnd(e).getTime() > now.getTime()

export function eventTitle(e: Pick<CalendarEvent, 'title' | 'type' | 'company'>, lang: Lang): string {
  if (e.title.trim()) return e.title.trim()
  const type = EVENT_META[e.type].label[lang]
  return e.company ? `${type} · ${e.company}` : type
}

export function matchesType(e: CalendarEvent, filter: TypeFilter) {
  return filter === 'all' || TYPE_FILTERS[filter].includes(e.type)
}
