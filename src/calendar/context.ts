import { createContext, useContext } from 'react'
import type { CalendarEvent, EventInput } from '../lib/events'
import type { GoogleCalendarInfo } from '../lib/googleCalendar'

export interface CalendarSettings {
  /** Google OAuth client ID (Web application type). Not a secret. */
  clientId: string
  /** Connected Google account (its primary calendar ID, i.e. the email); empty when not connected. */
  account: string
  calendarId: string
  calendarName: string
  /** Turn "Add to Google Calendar" on by default for new events. */
  autoSync: boolean
}

/** What the event editor is opened with: an existing event, or a draft for a new one. */
export type EditorTarget = { event: CalendarEvent } | { draft: Partial<EventInput> }

export interface SaveResult {
  id: string
  /** Set when the event was saved locally but Google Calendar sync failed. */
  syncError?: unknown
}

export interface CalendarContextValue {
  events: CalendarEvent[]
  settings: CalendarSettings
  updateSettings: (patch: Partial<CalendarSettings>) => void
  editor: EditorTarget | null
  openEditor: (target: EditorTarget) => void
  closeEditor: () => void
  /** Saves locally, then (if `sync`) to Google Calendar. Call from a click handler. */
  saveEvent: (input: EventInput, id: string | null, sync: boolean) => Promise<SaveResult>
  deleteEvent: (id: string) => Promise<void>
  connectGoogle: () => Promise<void>
  disconnectGoogle: () => void
  calendars: GoogleCalendarInfo[]
  refreshCalendars: () => Promise<void>
}

export const CalendarContext = createContext<CalendarContextValue | null>(null)

export function useCalendar(): CalendarContextValue {
  const ctx = useContext(CalendarContext)
  if (!ctx) throw new Error('useCalendar must be used inside <CalendarProvider>')
  return ctx
}
