// Service worker: opens the side panel from the toolbar icon, remembers which
// frame of a tab holds the form, and re-injects the content script on company
// sites the user explicitly allowed. It never touches page content itself.
import { isAtsHost } from '../core/hosts'
import { chromeStore } from '../panel/chromeStore'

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
