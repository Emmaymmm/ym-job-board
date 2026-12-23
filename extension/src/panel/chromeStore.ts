import { STORE_SCHEMA, emptyState, type ExtState, type ExtStore } from './api'

const KEY = 'ym_state'

/** Versioned extension storage. Older or missing fields fall back to defaults. */
function migrate(raw: unknown): ExtState {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Partial<ExtState>
  return { ...base, ...r, schema: STORE_SCHEMA, settings: { ...base.settings, ...(r.settings ?? {}) }, scan: { ...base.scan, ...(r.scan ?? {}) } }
}

export const chromeStore: ExtStore = {
  get: async () => migrate((await chrome.storage.local.get(KEY))[KEY]),
  update: async (fn) => {
    const next = fn(migrate((await chrome.storage.local.get(KEY))[KEY]))
    await chrome.storage.local.set({ [KEY]: next })
    return next
  },
  subscribe: (fn) => {
    const l = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[KEY]) fn(migrate(changes[KEY].newValue))
    }
    chrome.storage.onChanged.addListener(l)
    return () => chrome.storage.onChanged.removeListener(l)
  },
}
