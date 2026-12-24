import { useDraggable } from '@dnd-kit/core'
import { forwardRef, type HTMLAttributes, type ReactNode } from 'react'
import { useCalendar } from '../calendar/context'
import { useI18n, type TFunction } from '../i18n/context'
import { EVENT_META, eventStart, isoDate, isUpcoming, parseDate, sortEvents, type CalendarEvent } from '../lib/events'
import { STAGE_META } from '../lib/stages'
import { cn, formatRelativeDate, hostname } from '../lib/format'
import { countryLabel, countryOf } from '../lib/countries'
import type { Job, StageId } from '../types/job'
import { Icon, type IconName } from './ui/Icon'
import { StatusMenu } from './StatusMenu'
import { useInterviews } from '../interview/context'
import { ScorePill } from './ui/Score'

interface JobCardViewProps extends HTMLAttributes<HTMLDivElement> {
  job: Job
  /** Rendered in the top-right corner (the quick-move menu). */
  accessory?: ReactNode
  lifted?: boolean
}

function Meta({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Icon name={icon} className="size-3.5 shrink-0 text-ink-3" />
      <span className="truncate">{children}</span>
    </span>
  )
}

/**
 * One short "what's next" line, in priority order: the next interview / assessment / call,
 * then the follow-up date, the next action, the application deadline, the offer deadline.
 */
function cardLine(job: Job, events: CalendarEvent[], t: TFunction, locale: string, lang: 'en' | 'zh'): string | null {
  const today = isoDate(new Date())
  const short = (iso: string) => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(parseDate(iso))
  const next = sortEvents(events.filter((e) => e.jobId === job.id && isUpcoming(e) && (e.type === 'interview' || e.type === 'assessment' || e.type === 'call')))[0]
  if (next) return [EVENT_META[next.type].label[lang], new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(eventStart(next)), next.time].filter(Boolean).join(' · ')
  if (job.followUpDate && job.followUpDate >= today) return t('cardline.followUp', { date: short(job.followUpDate) })
  if (job.nextAction) return t('cardline.next', { text: job.nextAction })
  if (job.applicationDeadline && job.applicationDeadline >= today) return t('cardline.deadline', { date: short(job.applicationDeadline) })
  if (job.offerDeadline && job.offerDeadline >= today) return t('cardline.offer', { date: short(job.offerDeadline) })
  return null
}

/** Pure presentation, shared by the in-column card and the drag overlay. */
export const JobCardView = forwardRef<HTMLDivElement, JobCardViewProps>(function JobCardView(
  { job, accessory, lifted, className, ...rest },
  ref,
) {
  const { t, locale, lang } = useI18n()
  const { events } = useCalendar()
  const nextLine = cardLine(job, events, t, locale, lang)
  const interviews = useInterviews()
  // Interview stage: open the workspace, or offer to add one — never created automatically.
  const workspace = job.status === 'interviewing' ? (interviews.interviews.filter((i) => i.applicationId === job.id && i.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt)[0] ?? null) : undefined
  const stage = STAGE_META[job.status]
  const date = formatRelativeDate(job.appliedDate, t, locale)
  const country = countryOf(job)
  // Location line: "Kuala Lumpur · Malaysia", without repeating the country when the location already names it.
  const place = [job.location, country && !job.location.toLowerCase().includes(country.toLowerCase()) && !job.location.includes(countryLabel(country, 'zh')) ? countryLabel(country, lang) : ''].filter(Boolean).join(' · ')

  return (
    <div
      ref={ref}
      {...rest}
      className={cn(
        'group relative cursor-grab touch-none rounded-2xl border border-black/[0.04] bg-white p-4 select-none',
        'shadow-[0_1px_2px_rgba(0,0,0,0.04),0_1px_1px_rgba(0,0,0,0.02)] transition-all duration-300 ease-out',
        'hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.08)]',
        'focus-visible:ring-2 focus-visible:ring-[#0071e3]/40 focus-visible:outline-none',
        lifted && 'scale-[1.03] rotate-[1.5deg] cursor-grabbing shadow-[0_24px_48px_-12px_rgba(0,0,0,0.18)]',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-[10px] text-[15px] font-semibold',
            stage.tint,
            stage.text,
          )}
        >
          {job.company.trim().charAt(0).toUpperCase() || '·'}
        </div>
        <div className="min-w-0 flex-1 pt-px">
          <h3 className="truncate text-[15px] leading-5 font-semibold tracking-[-0.01em] text-ink">{job.company}</h3>
          <p className="truncate text-[13px] leading-5 text-ink-2">{job.role}</p>
        </div>
        <div className="-mt-1 -mr-1.5">{accessory}</div>
      </div>

      {job.analysis && <ScorePill score={job.analysis.score} className="mt-3" />}
      {/* A linked opportunity carries its own JD; only flag jobs that have none at all. */}
      {!job.jd.trim() && !job.opportunityId && (
        <p className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-[#fcf6ea] px-2 py-0.5 text-[11px] font-medium text-[#94701f]">
          <Icon name="warning" className="size-3" />
          {t('jd.missing')}
        </p>
      )}
      {nextLine && <p className="mt-2.5 truncate text-[11.5px] font-medium text-ink-2">{nextLine}</p>}
      {workspace !== undefined && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            if (workspace) interviews.openInterview(workspace.id)
            else interviews.openCreate({ applicationId: job.id })
          }}
          className="mt-2 -ml-1 rounded-full px-1 py-0.5 text-[11.5px] font-medium text-[#0071e3] hover:bg-[#0071e3]/[0.07]"
        >
          {workspace ? t('iv.openShort') : `+ ${t('iv.add')}`}
        </button>
      )}

      {(place || job.salary || date || job.link) && (
        <div className="mt-3.5 flex flex-col gap-1.5 text-[12px] text-ink-2">
          {place && <Meta icon="pin">{place}</Meta>}
          {job.salary && <Meta icon="money">{job.salary}</Meta>}
          {(date || job.link) && (
            <div className="flex items-center justify-between gap-2">
              {date ? <Meta icon="calendar">{date}</Meta> : <span />}
              {job.link && (
                <a
                  href={job.link}
                  target="_blank"
                  rel="noreferrer"
                  title={job.link}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="flex max-w-[55%] items-center gap-0.5 rounded-full px-2 py-0.5 text-[11.5px] font-medium text-[#0071e3] transition-colors hover:bg-[#0071e3]/[0.08]"
                >
                  <span className="truncate">{hostname(job.link)}</span>
                  <Icon name="arrowUpRight" className="size-3 shrink-0" />
                </a>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
})

interface JobCardProps {
  job: Job
  onOpen: (job: Job) => void
  onMove: (id: string, stage: StageId) => void
}

export function JobCard({ job, onOpen, onMove }: JobCardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: job.id, data: { job } })

  return (
    <JobCardView
      ref={setNodeRef}
      job={job}
      {...attributes}
      {...listeners}
      aria-label={`${job.company}, ${job.role}`}
      onClick={() => onOpen(job)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(job)
        else listeners?.onKeyDown?.(e)
      }}
      className={cn('animate-rise', isDragging && 'opacity-30')}
      accessory={<StatusMenu current={job.status} onSelect={(s) => onMove(job.id, s)} />}
    />
  )
}
