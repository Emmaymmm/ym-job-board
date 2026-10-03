// Test-harness stand-in for chrome.storage.local (same shape as the extension store).
import { emptyState, STORE_SCHEMA, type ExtState, type ExtStore } from '../src/panel/api'

const KEY = 'ym-ext-harness:state'
const read = (): ExtState => {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    const base = emptyState()
    return r ? { ...base, ...r, schema: STORE_SCHEMA, settings: { ...base.settings, ...(r.settings ?? {}), appUrl: location.origin } } : { ...base, settings: { ...base.settings, appUrl: location.origin } }
  } catch {
    return emptyState()
  }
}
const local = new Set<(s: ExtState) => void>()
window.addEventListener('storage', (e) => e.key === KEY && local.forEach((fn) => fn(read())))

export const harnessStore: ExtStore = {
  get: async () => read(),
  update: async (fn) => {
    const next = fn(read())
    localStorage.setItem(KEY, JSON.stringify(next))
    local.forEach((f) => f(next))
    return next
  },
  subscribe: (fn) => {
    local.add(fn)
    return () => local.delete(fn)
  },
}
