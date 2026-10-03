// Service worker: opens the side panel from the toolbar icon, remembers which
// frame of a tab holds the form, and re-injects the content script on company
// sites the user explicitly allowed. It never touches page content itself.
// Sprint 6B: also runs the Interview Companion's offscreen recorder (below).
import { isAtsHost } from '../core/hosts'
import { chromeStore } from '../panel/chromeStore'
import { mediaStore } from '../../../src/shared/media/mediaStore'
import { chromeCompanionStore, type ActiveRecording, type CompanionRecording, type RecMessage, type StartReply } from '../companion/state'

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  void chromeStore.update((s) => s)
})

chrome.runtime.onMessage.addListener((m, sender) => {
  if (m?.ns !== 'ym' || m.type !== 'frame' || sender.tab?.id == null) return
  const tabId = sender.tab.id
  const k = `frames:${tabId}`
  void chrome.storage.session.get(k).then(async (r) => {
    const frames = { ...(r[k] ?? {}), [sender.frameId ?? 0]: m.hasForm ? m.fields : 0 }
    await chrome.storage.session.set({ [k]: frames })
    const { settings } = await chromeStore.get()
    const hasForm = Object.values(frames).some((n) => Number(n) > 0)
    // While recording, every tab shows REC instead.
    if ((await chromeCompanionStore.get()).active) return void (await chrome.action.setBadgeText({ tabId, text: 'REC' }))
    // Chrome opens side panels only from a click; the badge says "this page has a form".
    if (settings.autoOpenPanel) await chrome.action.setBadgeText({ tabId, text: hasForm ? '●' : '' })
  })
})

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status === 'loading') await chrome.storage.session.remove(`frames:${tabId}`)
  if (info.status !== 'complete' || !tab.url || !/^https:/.test(tab.url)) return
  const u = new URL(tab.url)
  if (isAtsHost(u.hostname)) return
  // Company career sites: only where the user granted access.
  if (await chrome.permissions.contains({ origins: [`${u.origin}/*`] })) {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] }).catch(() => {})
  }
})

chrome.tabs.onRemoved.addListener((tabId) => void chrome.storage.session.remove(`frames:${tabId}`))

// --- Interview Companion -------------------------------------------------------
// The background worker owns the offscreen recorder's lifecycle and the recording
// metadata. It records nothing itself and starts nothing on its own: every
// recording begins with the user's Start Recording in the side panel.

const OFFSCREEN_URL = 'offscreen/index.html'

async function hasOffscreen() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT], documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)] })
  return contexts.length > 0
}
async function ensureOffscreen() {
  if (await hasOffscreen()) return
  // USER_MEDIA: a page the user can close (the side panel) must not end the recording.
  await chrome.offscreen.createDocument({ url: OFFSCREEN_URL, reasons: [chrome.offscreen.Reason.USER_MEDIA], justification: 'Record interview audio from the microphone after the user presses Start Recording.' })
}
async function closeOffscreen() {
  if (await hasOffscreen()) await chrome.offscreen.closeDocument().catch(() => {})
}

/** Recording is never hidden: REC on the toolbar icon (on every tab) while it runs. */
async function showRecordingBadge(on: boolean, paused = false) {
  const text = on ? (paused ? 'II' : 'REC') : ''
  await chrome.action.setBadgeBackgroundColor({ color: on ? '#d70015' : '#1d1d1f' })
  await chrome.action.setBadgeText({ text })
  await chrome.action.setTitle({ title: on ? 'Interview Companion — recording' : 'Application Assistant · Interview Companion' })
  // Tabs that carry their own badge (a detected form) show REC too while recording.
  const all = await chrome.storage.session.get(null)
  for (const k of Object.keys(all).filter((x) => x.startsWith('frames:'))) {
    const tabId = Number(k.slice(7))
    const hasForm = Object.values(all[k] ?? {}).some((n) => Number(n) > 0)
    await chrome.action.setBadgeText({ tabId, text: on ? text : hasForm ? '●' : '' }).catch(() => {})
  }
}

async function startRecording(m: Extract<RecMessage, { type: 'start'; to: 'bg' }>): Promise<StartReply> {
  const s = await chromeCompanionStore.get()
  if (s.active && (await hasOffscreen())) return { ok: false, error: 'recorder_error' }
  await ensureOffscreen()
  await chromeCompanionStore.update((x) => ({ ...x, lastStop: null, active: { recordingId: m.recordingId, interviewId: m.interviewId, label: m.label, status: 'starting', startedAt: Date.now(), activeMs: 0, resumedAt: 0, languageHint: m.languageHint, notes: m.notes } }))
  const r = (await chrome.runtime.sendMessage({ ns: 'ym-rec', to: 'offscreen', type: 'start', recordingId: m.recordingId, meta: { interviewId: m.interviewId, company: m.label.company, role: m.label.role, round: m.label.round, languageHint: m.languageHint, notes: m.notes } } satisfies RecMessage).catch(() => null)) as StartReply | null
  if (!r?.ok) {
    // No phantom recording state.
    await chromeCompanionStore.update((x) => ({ ...x, active: null }))
    await closeOffscreen()
    return r ?? { ok: false, error: 'recorder_error' }
  }
  await showRecordingBadge(true)
  return { ok: true }
}

async function finished(m: Extract<RecMessage, { type: 'finished' }>) {
  const s = await chromeCompanionStore.get()
  const a = s.active?.recordingId === m.recordingId ? s.active : null
  const meta = a ?? { interviewId: '', label: { company: '', role: '', round: '' }, languageHint: 'auto' as const, notes: '' }
  const rec: CompanionRecording = {
    id: m.recordingId,
    interviewId: meta.interviewId,
    purpose: 'real_interview',
    sourceType: 'microphone',
    mimeType: m.mimeType,
    fileSize: m.size,
    durationSeconds: m.durationSeconds,
    startedAt: m.startedAt,
    stoppedAt: m.stoppedAt,
    languageHint: meta.languageHint,
    notes: meta.notes,
    label: meta.label,
    state: meta.interviewId ? 'queued' : 'saved',
    error: m.reason === 'user' ? '' : m.reason,
    createdAt: Date.now(),
  }
  await chromeCompanionStore.update((x) => ({ ...x, active: null, recordings: [...x.recordings.filter((r) => r.id !== rec.id), rec].slice(-30), lastStop: m.reason === 'user' ? null : { recordingId: rec.id, reason: m.reason } }))
  // The interview was chosen before recording, so the hand-off is queued now; it waits (offline-safe) until the app is open.
  if (rec.interviewId) {
    const { label: _l, state: _s, error: _e, createdAt: _c, ...transfer } = rec
    await chromeStore.update((x) => ({ ...x, pendingActions: [...x.pendingActions, { id: crypto.randomUUID(), at: Date.now(), kind: 'attach_recording', recording: transfer }] }))
  }
  await showRecordingBadge(false)
  await closeOffscreen()
}

chrome.runtime.onMessage.addListener((m: RecMessage, sender, reply) => {
  if (m?.ns !== 'ym-rec' || m.to !== 'bg' || sender.id !== chrome.runtime.id) return
  if (m.type === 'start') {
    void startRecording(m).then(reply)
    return true
  }
  if (m.type === 'pause' || m.type === 'resume' || m.type === 'stop' || m.type === 'status') {
    void (async () => {
      if (!(await hasOffscreen())) return reply(null)
      reply(await chrome.runtime.sendMessage({ ns: 'ym-rec', to: 'offscreen', type: m.type } satisfies RecMessage).catch(() => null))
    })()
    return true
  }
  if (m.type === 'state') {
    const st = m.state
    if (st.status === 'idle') return
    void chromeCompanionStore.update((x) => (x.active && x.active.recordingId === st.recordingId ? { ...x, active: { ...x.active, status: st.status as ActiveRecording['status'], activeMs: st.activeMs, resumedAt: st.resumedAt, startedAt: st.startedAt || x.active.startedAt } } : x))
    if (st.status === 'paused' || st.status === 'recording') void showRecordingBadge(true, st.status === 'paused')
  }
  if (m.type === 'finished') void finished(m)
  if (m.type === 'failed') {
    void chromeCompanionStore.update((x) => ({ ...x, active: null, lastStop: { recordingId: m.recordingId, reason: m.code } }))
    void showRecordingBadge(false)
    void closeOffscreen()
  }
  if (m.type === 'delivered') {
    // The Career Workspace confirmed it stored the media: drop the extension's copy.
    void (async () => {
      for (const id of m.recordingIds) await mediaStore.purge(id).catch(() => {})
      await chromeCompanionStore.update((x) => ({ ...x, recordings: x.recordings.map((r) => (m.recordingIds.includes(r.id) ? { ...r, state: 'delivered' } : r)) }))
    })()
  }
})

/** Media hand-off to the Career Workspace, only to the bridge on the app's own origin. */
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'ym-media' || port.sender?.id !== chrome.runtime.id) return
  port.onMessage.addListener(async (msg: { recordingId?: string }) => {
    const { settings } = await chromeStore.get()
    const from = port.sender?.url ? new URL(port.sender.url).origin : ''
    const allowed = [new URL(settings.appUrl).origin, 'http://localhost:5173', 'http://127.0.0.1:5173']
    if (!from || !allowed.includes(from) || typeof msg.recordingId !== 'string') return port.postMessage({ error: 'not_allowed' })
    const blob = await mediaStore.getBlob(msg.recordingId).catch(() => undefined)
    if (!blob) return port.postMessage({ error: 'media_missing' })
    const CHUNK = 1 << 20
    for (let off = 0, seq = 0; off < blob.size; off += CHUNK, seq++) {
      const bytes = new Uint8Array(await blob.slice(off, off + CHUNK).arrayBuffer())
      port.postMessage({ seq, data: toBase64(bytes), last: off + CHUNK >= blob.size, mimeType: blob.type })
    }
  })
})

function toBase64(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
