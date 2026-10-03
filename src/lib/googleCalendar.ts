// Google Calendar via Google Identity Services (browser OAuth token flow).
// The access token lives only in memory and expires after about an hour;
// GIS renews it on the next user action.
import type { Lang } from '../i18n/context'
import { CodedError } from './errors'
import { eventEnd, eventStart, eventTitle, isoDate, type CalendarEvent } from './events'
import { eventDescription } from './ics'

const SCOPES = ['https://www.googleapis.com/auth/calendar.calendarlist.readonly', 'https://www.googleapis.com/auth/calendar.events'].join(' ')
const API = 'https://www.googleapis.com/calendar/v3'

interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
}
interface TokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void
}
interface GoogleOAuth2 {
  initTokenClient: (config: {
    client_id: string
    scope: string
    callback: (r: TokenResponse) => void
    error_callback?: (e: { type?: string; message?: string }) => void
  }) => TokenClient
  revoke: (token: string, done?: () => void) => void
}
declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } }
  }
}

let scriptPromise: Promise<GoogleOAuth2> | null = null

/** Load the Google Identity Services script once. */
export function loadGoogleIdentity(): Promise<GoogleOAuth2> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2)
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, defer: true })
    script.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google.accounts.oauth2) : reject(new CodedError('google_unavailable')))
    script.onerror = () => {
      scriptPromise = null
      reject(new CodedError('google_unavailable'))
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

let token: { value: string; expiresAt: number } | null = null
let client: { clientId: string; tokenClient: TokenClient; pending: ((r: TokenResponse) => void) | null } | null = null

export const hasValidToken = () => !!token && token.expiresAt > Date.now() + 60_000

/** Must be called from a click handler (before any `await`) so the browser allows the Google sign-in popup. */
export function requestToken(clientId: string, interactive: boolean): Promise<string> {
  if (hasValidToken()) return Promise.resolve(token!.value)
  const oauth2 = window.google?.accounts?.oauth2
  if (!oauth2) return loadGoogleIdentity().then(() => Promise.reject(new CodedError('google_retry')))
  if (!client || client.clientId !== clientId) {
    const c: NonNullable<typeof client> = {
      clientId,
      pending: null,
      tokenClient: oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPES,
        callback: (r) => c.pending?.(r),
        error_callback: () => c.pending?.({ error: 'popup_closed' }),
      }),
    }
    client = c
  }
  const c = client
  return new Promise((resolve, reject) => {
    c.pending = (r) => {
      c.pending = null
      if (r.access_token) {
        token = { value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 }
        resolve(r.access_token)
      } else reject(new CodedError('google_denied'))
    }
    c.tokenClient.requestAccessToken({ prompt: interactive ? 'consent' : '' })
  })
}

export function disconnectGoogle() {
  if (token) window.google?.accounts?.oauth2?.revoke(token.value)
  token = null
}

async function api<T>(accessToken: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', ...init.headers },
  })
  if (res.status === 401) {
    token = null
    throw new CodedError('google_expired')
  }
  if (!res.ok && res.status !== 204 && res.status !== 410) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null
    throw new Error(`Google Calendar: ${body?.error?.message ?? res.statusText}`)
  }
  return (res.status === 204 || res.status === 410 ? null : await res.json()) as T
}

export interface GoogleCalendarInfo {
  id: string
  summary: string
  primary: boolean
}

/** Calendars the user can add events to. */
export async function listCalendars(accessToken: string): Promise<GoogleCalendarInfo[]> {
  const data = await api<{ items?: Array<{ id: string; summary?: string; summaryOverride?: string; primary?: boolean }> }>(
    accessToken,
    '/users/me/calendarList?minAccessRole=writer',
  )
  return (data.items ?? []).map((c) => ({ id: c.id, summary: c.summaryOverride || c.summary || c.id, primary: !!c.primary }))
}

const pad = (n: number) => String(n).padStart(2, '0')
const localDateTime = (d: Date) => `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`

function toGoogle(e: CalendarEvent, lang: Lang) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return {
    summary: eventTitle(e, lang),
    description: eventDescription(e, lang),
    location: e.meetingLink || undefined,
    start: e.time ? { dateTime: localDateTime(eventStart(e)), timeZone } : { date: e.date },
    end: e.time ? { dateTime: localDateTime(eventEnd(e)), timeZone } : { date: isoDate(eventEnd(e)) },
    reminders: { useDefault: true },
    extendedProperties: { private: { ymJobBoardId: e.id } },
  }
}

/** Create the event, or update it if it already exists in Google Calendar. */
export async function upsertGoogleEvent(accessToken: string, calendarId: string, e: CalendarEvent, lang: Lang) {
  const body = JSON.stringify(toGoogle(e, lang))
  if (e.google) {
    const updated = await api<{ id: string } | null>(
      accessToken,
      `/calendars/${encodeURIComponent(e.google.calendarId)}/events/${encodeURIComponent(e.google.eventId)}`,
      { method: 'PATCH', body },
    )
    if (updated) return { calendarId: e.google.calendarId, eventId: updated.id }
    // Deleted on Google's side (410): create it again below.
  }
  const created = await api<{ id: string }>(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events`, { method: 'POST', body })
  return { calendarId, eventId: created.id }
}

export async function deleteGoogleEvent(accessToken: string, google: NonNullable<CalendarEvent['google']>) {
  await api(accessToken, `/calendars/${encodeURIComponent(google.calendarId)}/events/${encodeURIComponent(google.eventId)}`, { method: 'DELETE' })
}

/** "Add to Google Calendar" link that works without connecting an account. */
export function googleTemplateUrl(e: CalendarEvent, lang: Lang): string {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const dates = e.time ? `${fmt(eventStart(e))}/${fmt(eventEnd(e))}` : `${e.date.replace(/-/g, '')}/${isoDate(eventEnd(e)).replace(/-/g, '')}`
  const params = new URLSearchParams({ action: 'TEMPLATE', text: eventTitle(e, lang), dates, details: eventDescription(e, lang) })
  if (e.meetingLink) params.set('location', e.meetingLink)
  return `https://calendar.google.com/calendar/render?${params}`
}
