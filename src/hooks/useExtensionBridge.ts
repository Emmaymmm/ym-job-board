import { useCallback, useEffect, useRef, useState } from 'react'
import { APP_SOURCE, EXT_SOURCE, type AppMessage, type AutofillProfile, type ExtMessage, type PendingAction } from '../shared/autofill'

type WithoutSource<T> = T extends unknown ? Omit<T, 'source'> : never

export type ActionResult = { handled: true; applicationId?: string } | { handled: false }

/**
 * The app's side of the Application Assistant bridge. The extension's bridge
 * content script runs only on this app's origin and talks to it through
 * window.postMessage; nothing else crosses the boundary.
 */
export function useExtensionBridge(onActions: (actions: PendingAction[]) => ActionResult[], onSynced: (version: string, at: number) => void) {
  const [extension, setExtension] = useState<{ version: string; syncedVersion: string; syncedAt: number } | null>(null)
  const handlers = useRef({ onActions, onSynced })
  useEffect(() => {
    handlers.current = { onActions, onSynced }
  })
  const pendingSync = useRef<((ok: boolean) => void) | null>(null)
  const pendingMedia = useRef(new Map<string, { resolve: (b: Blob) => void; reject: (e: Error) => void }>())

  const post = useCallback((m: WithoutSource<AppMessage>) => window.postMessage({ ...m, source: APP_SOURCE }, location.origin), [])

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      // Only the bridge on this page, never other frames or origins.
      if (e.source !== window || e.origin !== location.origin) return
      const m = e.data as ExtMessage | undefined
      if (!m || m.source !== EXT_SOURCE) return
      if (m.type === 'present') setExtension({ version: m.version, syncedVersion: m.syncedVersion, syncedAt: m.syncedAt })
      if (m.type === 'synced') {
        handlers.current.onSynced(m.profileVersion, m.at)
        setExtension((x) => (x ? { ...x, syncedVersion: m.profileVersion, syncedAt: m.at } : x))
        pendingSync.current?.(true)
        pendingSync.current = null
      }
      if (m.type === 'media' || m.type === 'media-error') {
        const p = pendingMedia.current.get(m.recordingId)
        pendingMedia.current.delete(m.recordingId)
        if (m.type === 'media' && m.blob instanceof Blob) p?.resolve(m.blob)
        else p?.reject(new Error(m.type === 'media-error' ? m.error : 'media_missing'))
      }
      if (m.type === 'actions' && m.actions.length) {
        const results = handlers.current.onActions(m.actions)
        const created = m.actions.flatMap((a, i) => {
          const r = results[i]
          return a.kind === 'create_application' && r?.handled && r.applicationId ? [{ actionId: a.id, applicationId: r.applicationId }] : []
        })
        const acked = m.actions.filter((_, i) => results[i]?.handled).map((a) => a.id)
        if (acked.length) post({ type: 'ack', actionIds: acked, created })
      }
    }
    window.addEventListener('message', onMessage)
    post({ type: 'hello' })
    return () => window.removeEventListener('message', onMessage)
  }, [post])

  /** Hand the sanitized profile to the extension; resolves true once it confirms. */
  const sync = useCallback(
    (profile: AutofillProfile) =>
      new Promise<boolean>((resolve) => {
        pendingSync.current = resolve
        post({ type: 'sync', profile })
        setTimeout(() => {
          if (pendingSync.current === resolve) {
            pendingSync.current = null
            resolve(false)
          }
        }, 3000)
      }),
    [post],
  )

  /** Ask the extension for a recording's media; it arrives as a Blob on this window. */
  const requestMedia = useCallback(
    (recordingId: string) =>
      new Promise<Blob>((resolve, reject) => {
        if (pendingMedia.current.has(recordingId)) return reject(new Error('busy'))
        pendingMedia.current.set(recordingId, { resolve, reject })
        post({ type: 'media-request', recordingId })
        // Large files take a moment to cross; give up quietly and retry on the next delivery.
        setTimeout(() => {
          if (pendingMedia.current.get(recordingId)?.resolve === resolve) {
            pendingMedia.current.delete(recordingId)
            reject(new Error('timeout'))
          }
        }, 120_000)
      }),
    [post],
  )
  /** Acknowledge actions handled later (e.g. after the media arrived). */
  const ack = useCallback((actionIds: string[]) => post({ type: 'ack', actionIds }), [post])

  return { extension, sync, requestMedia, ack }
}
