import type { AutofillProfile } from '../../../src/shared/autofill'
import { isAtsHost } from '../core/hosts'
import type { AssistContext, PageSnapshot } from '../core/types'
import type { PageTransport } from './api'

/** Side panel ↔ the active tab's content script (the frame that holds the form). */
export function chromeTransport(): PageTransport {
  let last: { profile: AutofillProfile | null; ctx: AssistContext } | null = null
  const listeners = new Set<(s: PageSnapshot) => void>()
  const activeTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]

  const frameFor = async (tabId: number) => {
    const k = `frames:${tabId}`
    const frames = ((await chrome.storage.session.get(k))[k] ?? {}) as Record<string, number>
    const best = Object.entries(frames).sort((a, b) => b[1] - a[1])[0]
    return best && best[1] > 0 ? Number(best[0]) : 0
  }

  const send = async <T,>(msg: Record<string, unknown>): Promise<T | null> => {
    const tab = await activeTab()
    if (!tab?.id || !/^https?:/.test(tab.url ?? '')) return null
    try {
      return (await chrome.tabs.sendMessage(tab.id, { ns: 'ym-page', ...msg }, { frameId: await frameFor(tab.id) })) as T
    } catch {
      return null
    }
  }

  const origin = async () => {
    const tab = await activeTab()
    try {
      const u = new URL(tab?.url ?? '')
      return /^https?:$/.test(u.protocol) ? u : null
    } catch {
      return null
    }
  }

  const inject = async () => {
    const tab = await activeTab()
    if (!tab?.id) return
    if (await send<boolean>({ type: 'ping' })) return
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content.js'] })
  }

  const reconfigure = async () => {
    if (!last) return
    const s = await send<PageSnapshot>({ type: 'configure', profile: last.profile, ctx: last.ctx })
    if (s) for (const fn of listeners) fn(s)
  }

  chrome.runtime.onMessage.addListener((m, sender) => {
    if (m?.ns === 'ym' && m.type === 'snapshot') void activeTab().then((t) => t?.id === sender.tab?.id && listeners.forEach((fn) => fn(m.snapshot)))
  })
  chrome.tabs.onActivated.addListener(() => void reconfigure())
  chrome.tabs.onUpdated.addListener((_id, info, tab) => info.status === 'complete' && tab.active && void reconfigure())

  return {
    configure: async (profile, ctx) => {
      last = { profile, ctx }
      return send<PageSnapshot>({ type: 'configure', profile, ctx })
    },
    rescan: () => send<PageSnapshot>({ type: 'rescan' }),
    insert: async (id, value) => !!(await send<boolean>({ type: 'insert', id, value })),
    fillConfirmed: async () => (await send<number>({ type: 'fill' })) ?? 0,
    skip: async (id) => void (await send({ type: 'skip', id })),
    reset: async (id) => void (await send({ type: 'reset', id })),
    reveal: async (id) => void (await send({ type: 'reveal', id })),
    subscribe: (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    sitePermission: async () => {
      const u = await origin()
      if (!u) return null
      if (isAtsHost(u.hostname)) return { origin: u.origin, granted: true }
      const granted = await chrome.permissions.contains({ origins: [`${u.origin}/*`] })
      if (granted) await inject()
      return { origin: u.origin, granted }
    },
    requestSitePermission: async () => {
      const u = await origin()
      if (!u) return false
      // Must run from the user's click in the panel; Chrome shows its own prompt.
      const ok = await chrome.permissions.request({ origins: [`${u.origin}/*`] })
      if (ok) await inject()
      return ok
    },
  }
}
