import { useCallback } from 'react'
import { useCalendar } from '../calendar/context'
import type { EventInput, EventType } from '../lib/events'
import type { Job } from '../types/job'

export type DateKind = 'followUp' | 'deadline' | 'offer'
const FIELD: Record<DateKind, 'followUpDate' | 'applicationDeadline' | 'offerDeadline'> = { followUp: 'followUpDate', deadline: 'applicationDeadline', offer: 'offerDeadline' }
const TYPE: Record<DateKind, EventType> = { followUp: 'followup', deadline: 'deadline', offer: 'offer' }

export interface DateFields {
  followUpDate?: string
  applicationDeadline?: string
  offerDeadline?: string
  /** Which deadlines the user wants on the Calendar (follow-ups always are). */
  calendar: { deadline: boolean; offer: boolean }
}

/**
 * Keeps an application's follow-up / deadline / offer dates in step with linked
 * Calendar events: create once, update in place, remove when cleared.
 */
export function useJobDates() {
  const { events, saveEvent, deleteEvent } = useCalendar()

  return useCallback(
    async (job: Job, next: DateFields): Promise<Job['dateEvents']> => {
      const out: NonNullable<Job['dateEvents']> = { ...job.dateEvents }
      for (const kind of ['followUp', 'deadline', 'offer'] as const) {
        const date = next[FIELD[kind]] ?? ''
        const wanted = !!date && (kind === 'followUp' || next.calendar[kind])
        const current = events.find((e) => e.id === out[kind])
        if (!wanted) {
          if (current) await deleteEvent(current.id)
          delete out[kind]
          continue
        }
        if (current) {
          if (current.date !== date || current.company !== job.company || current.role !== job.role) {
            await saveEvent({ ...current, date, company: job.company, role: job.role }, current.id, false)
          }
          continue
        }
        // An event the user already made for this date is linked rather than duplicated.
        const same = events.find((e) => e.jobId === job.id && e.type === TYPE[kind] && e.date === date)
        if (same) {
          out[kind] = same.id
          continue
        }
        const input: EventInput = {
          type: TYPE[kind],
          title: '',
          date,
          time: '',
          duration: 15,
          jobId: job.id,
          company: job.company,
          role: job.role,
          market: job.market,
          goalId: '',
          interviewId: '',
          notes: '',
          meetingLink: '',
          google: null,
        }
        out[kind] = (await saveEvent(input, null, false)).id
      }
      return out
    },
    [events, saveEvent, deleteEvent],
  )
}
