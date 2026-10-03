// Closed beta, browser side: the tester's invite code, and anonymous product events.
// Everything here is a no-op unless the server runs with INVITE_CODES.
import { readKey, writeKey } from './storage'

export const INVITE_KEY = 'ym-job-board:beta-invite'
const ANON_KEY = 'ym-job-board:beta-anon'

let enabled = false

export const storedInvite = (): string => {
  const v = readKey(INVITE_KEY)
  return typeof v === 'string' ? v : ''
}

export const saveInvite = (code: string) => writeKey(INVITE_KEY, code.trim().toLowerCase())

/** Sent with every API call; the server ignores it when the beta is off. */
export function inviteHeaders(): Record<string, string> {
  const code = storedInvite()
  return code ? { 'X-Invite-Code': code } : {}
}

export interface BetaStatus {
  /** The server wants an invite code. */
  invite: boolean
}

/** null when there is no server (static preview); then the app runs as before. */
export async function betaStatus(): Promise<BetaStatus | null> {
  try {
    const res = await fetch('/api/ai/status')
    if (!res.ok) return null
    const data = (await res.json()) as { invite?: unknown }
    return { invite: data.invite === true }
  } catch {
    return null
  }
}

export type VerifyResult = 'ok' | 'invalid' | 'unreachable'

export async function verifyInvite(code: string): Promise<VerifyResult> {
  try {
    const res = await fetch('/api/beta/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    return res.ok ? 'ok' : res.status === 401 ? 'invalid' : 'unreachable'
  } catch {
    return 'unreachable'
  }
}

export function enableTracking() {
  enabled = true
}

function anonId(): string {
  const v = readKey(ANON_KEY)
  if (typeof v === 'string' && v) return v
  const id = crypto.randomUUID()
  writeKey(ANON_KEY, id)
  return id
}

/**
 * Record a product event: a name and small labels (a page, a stage), never the user's content.
 * Fire-and-forget: tracking must never slow down or break the app.
 */
export function track(name: string, props: Record<string, string | number | boolean> = {}) {
  if (!enabled) return
  void fetch('/api/beta/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...inviteHeaders() },
    body: JSON.stringify({ name, props, anon: anonId() }),
    keepalive: true,
  }).catch(() => undefined)
}

export async function sendFeedback(input: { message: string; rating: number | null; page: string; lang: string }): Promise<boolean> {
  try {
    const res = await fetch('/api/beta/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...inviteHeaders() },
      body: JSON.stringify(input),
    })
    return res.ok
  } catch {
    return false
  }
}

/** The page part of the hash only ("#interview/abc" → "interview"), so no ids are sent. */
export const currentPage = () => location.hash.slice(1).split(/[/?]/)[0] || 'board'
