// Runs only on the Career Workspace's own origin. Receives the sanitized
// Autofill Profile when the user presses "Sync to Extension", and hands queued
// actions (Mark as Applied, Create Application…) to the app, which applies them.
import { APP_SOURCE, AUTOFILL_SCHEMA, EXT_SOURCE, type AppMessage, type AutofillProfile, type ExtMessage } from '../../../src/shared/autofill'
import type { ExtStore } from '../panel/api'

type WithoutSource<T> = T extends unknown ? Omit<T, 'source'> : never

const validProfile = (p: unknown): p is AutofillProfile => {
  const r = p as AutofillProfile | null
  return !!r && r.schema === AUTOFILL_SCHEMA && typeof r.personal === 'object' && Array.isArray(r.applications) && Array.isArray(r.applicationAnswers) && typeof r.profileVersion === 'string'
}

/** How the bridge reaches the extension's stored recordings (runtime port in the extension, stub in the harness). */
export interface MediaSource {
  fetch: (recordingId: string) => Promise<Blob>
  delivered: (recordingIds: string[]) => void
}

export function startBridge(win: Window, store: ExtStore, version: string, media?: MediaSource) {
  const post = (m: WithoutSource<ExtMessage>) => win.postMessage({ ...m, source: EXT_SOURCE }, win.location.origin)
  let delivering = 0

  const announce = async () => {
    const s = await store.get()
    post({ type: 'present', version, syncedVersion: s.profile?.profileVersion ?? '', syncedAt: s.syncedAt })
  }
  const deliver = () => {
    clearTimeout(delivering)
    delivering = win.setTimeout(async () => {
      const s = await store.get()
      if (s.pendingActions.length) post({ type: 'actions', actions: s.pendingActions })
    }, 150)
  }

  win.addEventListener('message', (e: MessageEvent) => {
    // Only the app page itself — not iframes, not other origins.
    if (e.source !== win || e.origin !== win.location.origin) return
    const m = e.data as AppMessage | undefined
    if (!m || m.source !== APP_SOURCE) return
    if (m.type === 'hello') {
      void announce()
      deliver()
    } else if (m.type === 'sync') {
      if (!validProfile(m.profile)) return
      const at = Date.now()
      void store.update((s) => ({ ...s, profile: m.profile, syncedAt: at })).then(() => post({ type: 'synced', profileVersion: m.profile.profileVersion, at }))
    } else if (m.type === 'media-request') {
      // The app asks for a recording it was told about in an attach_recording action.
      if (!media || typeof m.recordingId !== 'string') return
      void media
        .fetch(m.recordingId)
        .then((blob) => post({ type: 'media', recordingId: m.recordingId, blob }))
        .catch((e) => post({ type: 'media-error', recordingId: m.recordingId, error: e instanceof Error ? e.message : 'media_missing' }))
    } else if (m.type === 'ack') {
      void store.get().then((s) => {
        const ids = s.pendingActions.flatMap((a) => (a.kind === 'attach_recording' && m.actionIds.includes(a.id) ? [a.recording.id] : []))
        if (ids.length) media?.delivered(ids)
      })
      void store.update((s) => {
        const acked = new Set(m.actionIds)
        const links = { ...s.links }
        const pendingCreates = { ...s.pendingCreates }
        let profile = s.profile
        for (const c of m.created ?? []) {
          const key = pendingCreates[c.actionId]
          if (key) links[key] = c.applicationId
          delete pendingCreates[c.actionId]
          // Make the new application matchable now; the next sync brings the full record.
          const a = s.pendingActions.find((x) => x.id === c.actionId)
          if (profile && a?.kind === 'create_application' && !profile.applications.some((x) => x.id === c.applicationId))
            profile = { ...profile, applications: [...profile.applications, { id: c.applicationId, company: a.draft.company, role: a.draft.role, location: a.draft.location, link: a.draft.link, sourceUrl: '', status: 'preparing', market: a.draft.market, language: '', resumeId: '', jd: a.draft.jd.slice(0, 4000) }] }
        }
        return { ...s, profile, links, pendingCreates, pendingActions: s.pendingActions.filter((x) => !acked.has(x.id)) }
      })
    }
  })
  store.subscribe((s) => s.pendingActions.length && deliver())
  void announce()
  deliver()
}
