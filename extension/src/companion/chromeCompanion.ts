// Side-panel side of the Interview Companion: talks to the background worker
// (which runs the offscreen recorder) and reads the active tab's URL for
// meeting-page detection. Nothing here reads page content.
import type { RecorderState } from '../../../src/shared/media/recorder'
import type { RecMessage, StartReply } from './state'

export interface RecorderClient {
  start: (x: Extract<RecMessage, { type: 'start'; to: 'bg' }>) => Promise<StartReply>
  pause: () => Promise<void>
  resume: () => Promise<void>
  stop: () => Promise<void>
  /** The offscreen recorder's state, or null when no recorder is running. */
  status: () => Promise<RecorderState | null>
}

const toBg = <T,>(m: RecMessage) => chrome.runtime.sendMessage(m).catch(() => null) as Promise<T | null>

export const chromeRecorder: RecorderClient = {
  start: async (x) => (await toBg<StartReply>(x)) ?? { ok: false, error: 'recorder_error' },
  pause: async () => void (await toBg({ ns: 'ym-rec', to: 'bg', type: 'pause' })),
  resume: async () => void (await toBg({ ns: 'ym-rec', to: 'bg', type: 'resume' })),
  stop: async () => void (await toBg({ ns: 'ym-rec', to: 'bg', type: 'stop' })),
  status: () => toBg<RecorderState>({ ns: 'ym-rec', to: 'bg', type: 'status' }),
}

export interface TabInfo {
  id: number
  url: string
}

/** The tab the side panel sits beside. If the panel itself is open as a tab or popup, the last focused browser window's tab. */
export async function activeTab(): Promise<TabInfo | null> {
  // In the real side panel getCurrent() is undefined; opened as a tab/popup it is the panel itself.
  const self = await chrome.tabs.getCurrent().catch(() => undefined)
  let [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab || (self && tab.id === self.id)) {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null)
    if (win?.id != null) [tab] = await chrome.tabs.query({ active: true, windowId: win.id })
  }
  return tab?.id != null ? { id: tab.id, url: tab.url ?? '' } : null
}

export function watchActiveTab(fn: (t: TabInfo | null) => void): () => void {
  const refresh = () => void activeTab().then(fn)
  const onUpdated = (_id: number, info: { url?: string; status?: string }) => (info.url || info.status === 'complete') && refresh()
  chrome.tabs.onActivated.addListener(refresh)
  chrome.tabs.onUpdated.addListener(onUpdated)
  chrome.windows.onFocusChanged.addListener(refresh)
  refresh()
  return () => {
    chrome.tabs.onActivated.removeListener(refresh)
    chrome.tabs.onUpdated.removeListener(onUpdated)
    chrome.windows.onFocusChanged.removeListener(refresh)
  }
}

/** Does this tab have a detected application form (from the content script's report)? */
export async function tabHasForm(tabId: number): Promise<boolean> {
  const k = `frames:${tabId}`
  const frames = ((await chrome.storage.session.get(k))[k] ?? {}) as Record<string, number>
  return Object.values(frames).some((n) => Number(n) > 0)
}

export type MicAccess = 'granted' | 'denied' | 'needs_tab'

/**
 * The offscreen recorder cannot show Chrome's microphone prompt, so the extension
 * gets permission from a visible page first — only when Start Recording is clicked.
 * If the side panel cannot show the prompt either, a small extension tab asks once.
 */
export async function ensureMicAccess(): Promise<MicAccess> {
  const query = async () => (await navigator.permissions.query({ name: 'microphone' as PermissionName }).catch(() => null))?.state ?? 'prompt'
  const state = await query()
  if (state === 'granted') return 'granted'
  if (state === 'denied') return 'denied'
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true })
    s.getTracks().forEach((t) => t.stop())
    return 'granted'
  } catch {
    if ((await query()) === 'denied') return 'denied'
    await chrome.tabs.create({ url: chrome.runtime.getURL('permission/index.html') })
    return 'needs_tab'
  }
}

export const openMicSettings = () => void chrome.tabs.create({ url: `chrome://settings/content/siteDetails?site=${encodeURIComponent(chrome.runtime.getURL('').replace(/\/$/, ''))}` })
