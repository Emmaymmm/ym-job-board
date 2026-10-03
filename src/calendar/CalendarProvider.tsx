import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { usePersistentState } from '../hooks/usePersistentState'
import { useI18n } from '../i18n/context'
import { CodedError } from '../lib/errors'
import { parseEvents, type CalendarEvent, type EventInput } from '../lib/events'
import {
  deleteGoogleEvent,
  disconnectGoogle as revokeGoogle,
  listCalendars,
  loadGoogleIdentity,
  requestToken,
  upsertGoogleEvent,
  type GoogleCalendarInfo,
} from '../lib/googleCalendar'
import { CALENDAR_KEY, EVENTS_KEY } from '../lib/storage'
import { CalendarContext, type CalendarSettings, type EditorTarget, type SaveResult } from './context'

const ENV_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? ''

function parseCalendarSettings(raw: unknown): CalendarSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : '')
  return {
    clientId: s('clientId') || ENV_CLIENT_ID,
    account: s('account'),
    calendarId: s('calendarId'),
    calendarName: s('calendarName'),
    autoSync: r.autoSync !== false,
  }
}

export function CalendarProvider({ children }: { children: ReactNode }) {
  const { lang } = useI18n()
  const [events, setEvents] = usePersistentState(EVENTS_KEY, parseEvents)
  const [settings, setSettings] = usePersistentState(CALENDAR_KEY, parseCalendarSettings)
  const [editor, setEditor] = useState<EditorTarget | null>(null)
  const [calendars, setCalendars] = useState<GoogleCalendarInfo[]>([])

  // Load Google's script ahead of time so a click can open the sign-in popup immediately.
  useEffect(() => {
    if (settings.clientId) loadGoogleIdentity().catch(() => {})
  }, [settings.clientId])

  const updateSettings = useCallback((patch: Partial<CalendarSettings>) => setSettings((s) => ({ ...s, ...patch })), [setSettings])

  const token = useCallback(
    (interactive: boolean) => {
      if (!settings.clientId) return Promise.reject(new CodedError('google_no_client'))
      return requestToken(settings.clientId, interactive)
    },
    [settings.clientId],
  )

  const saveEvent = useCallback(
    async (input: EventInput, id: string | null, sync: boolean): Promise<SaveResult> => {
      // Ask for the token first, while still inside the click that triggered this.
      const tokenPromise = sync ? token(false) : null
      const now = Date.now()
      const existing = id ? events.find((e) => e.id === id) : undefined
      const saved: CalendarEvent = existing ? { ...existing, ...input, updatedAt: now } : { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now }
      setEvents((prev) => (existing ? prev.map((e) => (e.id === saved.id ? saved : e)) : [...prev, saved]))
      if (!tokenPromise) return { id: saved.id }
      try {
        const google = await upsertGoogleEvent(await tokenPromise, settings.calendarId || 'primary', saved, lang)
        setEvents((prev) => prev.map((e) => (e.id === saved.id ? { ...e, google } : e)))
        return { id: saved.id }
      } catch (syncError) {
        return { id: saved.id, syncError }
      }
    },
    [events, setEvents, token, settings.calendarId, lang],
  )

  const deleteEvent = useCallback(
    async (id: string) => {
      const event = events.find((e) => e.id === id)
      setEvents((prev) => prev.filter((e) => e.id !== id))
      // Remove the Google copy too when we can; a failure leaves it there.
      if (event?.google && settings.account) {
        try {
          await deleteGoogleEvent(await token(false), event.google)
        } catch {
          // best effort
        }
      }
    },
    [events, setEvents, settings.account, token],
  )

  const refreshCalendars = useCallback(async () => {
    setCalendars(await listCalendars(await token(false)))
  }, [token])

  const connectGoogle = useCallback(async () => {
    const list = await listCalendars(await token(true))
    setCalendars(list)
    const primary = list.find((c) => c.primary) ?? list[0]
    setSettings((s) => {
      const keep = list.find((c) => c.id === s.calendarId)
      const chosen = keep ?? primary
      return { ...s, account: primary?.id ?? 'connected', calendarId: chosen?.id ?? 'primary', calendarName: chosen?.summary ?? '' }
    })
  }, [token, setSettings])

  const disconnectGoogle = useCallback(() => {
    revokeGoogle()
    setCalendars([])
    setSettings((s) => ({ ...s, account: '', calendarId: '', calendarName: '' }))
  }, [setSettings])

  const value = useMemo(
    () => ({
      events,
      settings,
      updateSettings,
      editor,
      openEditor: setEditor,
      closeEditor: () => setEditor(null),
      saveEvent,
      deleteEvent,
      connectGoogle,
      disconnectGoogle,
      calendars,
      refreshCalendars,
    }),
    [events, settings, updateSettings, editor, saveEvent, deleteEvent, connectGoogle, disconnectGoogle, calendars, refreshCalendars],
  )
  return <CalendarContext.Provider value={value}>{children}</CalendarContext.Provider>
}
