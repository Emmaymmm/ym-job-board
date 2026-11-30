// Cloud sync through a private GitHub repository the user owns (e.g. "you/ym-job-board-data").
// Each stored key is one file, data/<name>.json. Pulls happen at start-up, on focus and every
// minute; local changes are pushed a couple of seconds after they happen, as one commit.
// When the same key changed on two devices, the last one pushed wins.
// Test builds (PR previews, STORAGE_NS set) only read: they copy the real data and never upload.
import { physicalKey, STORAGE_NS, writeListeners } from '../lib/storage'

const PREFIX = 'ym-job-board:'
/** Settings shared by the real site and its test builds on the same browser (never uploaded). */
export const CLOUD_CONFIG_KEY = 'ym-job-board:cloud'
export const AI_KEY_KEY = 'ym-job-board:anthropic-key'
const META_KEY = 'ym-job-board:cloud-meta'
const BACKUP_KEY = 'ym-job-board:pre-sync-backup'
/** Per-device keys: connection settings, sync bookkeeping, the extension link and Google sign-in. */
const LOCAL_ONLY = new Set([CLOUD_CONFIG_KEY, AI_KEY_KEY, META_KEY, BACKUP_KEY, 'ym-job-board:extension-sync', 'ym-job-board:calendar'])

export const READ_ONLY = STORAGE_NS !== ''

export interface CloudConfig {
  /** "owner/name" */
  repo: string
  token: string
  branch: string
}

interface Meta {
  /** Last known blob sha of each key's file. */
  shas: Record<string, string>
  /** Keys changed here and not yet uploaded. */
  dirty: Record<string, true>
  lastSync: number
}

export type CloudStatus =
  | { phase: 'off' }
  | { phase: 'syncing'; lastSync: number }
  | { phase: 'ok'; lastSync: number }
  | { phase: 'error'; lastSync: number; message: string; auth: boolean }

const isSynced = (key: string) => key.startsWith(PREFIX) && !LOCAL_ONLY.has(key)

// --- local bookkeeping ------------------------------------------------------------

function readRaw(physical: string): string | null {
  try {
    return localStorage.getItem(physical)
  } catch {
    return null
  }
}
function writeRaw(physical: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(physical)
    else localStorage.setItem(physical, value)
  } catch {
    // storage full or unavailable
  }
}

export function readConfig(): CloudConfig | null {
  try {
    const c = JSON.parse(readRaw(CLOUD_CONFIG_KEY) ?? 'null') as Partial<CloudConfig> | null
    return c && typeof c.repo === 'string' && typeof c.token === 'string' && c.repo && c.token ? { repo: c.repo, token: c.token, branch: c.branch || 'main' } : null
  } catch {
    return null
  }
}

function readMeta(): Meta {
  try {
    const m = JSON.parse(readRaw(physicalKey(META_KEY)) ?? 'null') as Partial<Meta> | null
    return { shas: m?.shas ?? {}, dirty: m?.dirty ?? {}, lastSync: m?.lastSync ?? 0 }
  } catch {
    return { shas: {}, dirty: {}, lastSync: 0 }
  }
}
const saveMeta = (m: Meta) => writeRaw(physicalKey(META_KEY), JSON.stringify(m))

/** Every synced key currently stored on this device (logical names). */
function localKeys(): string[] {
  const keys: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(STORAGE_NS) && isSynced(k.slice(STORAGE_NS.length))) keys.push(k.slice(STORAGE_NS.length))
    }
  } catch {
    // unavailable
  }
  return keys
}

// --- status for the Settings screen -----------------------------------------------------

let status: CloudStatus = readConfig() ? { phase: 'ok', lastSync: readMeta().lastSync } : { phase: 'off' }
const statusListeners = new Set<() => void>()
const setStatus = (s: CloudStatus) => {
  status = s
  statusListeners.forEach((fn) => fn())
}
export const getStatus = () => status
export function subscribeStatus(fn: () => void) {
  statusListeners.add(fn)
  return () => void statusListeners.delete(fn)
}

// --- GitHub API -----------------------------------------------------------------

class GhError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function gh<T>(cfg: CloudConfig, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response
  try {
    res = await fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {
      method: init?.method ?? 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
    })
  } catch {
    throw new GhError(0, 'offline')
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string }
    throw new GhError(res.status, body.message || `GitHub ${res.status}`)
  }
  return (await res.json()) as T
}

const fileOf = (key: string) => `data/${encodeURIComponent(key.slice(PREFIX.length))}.json`
const keyOf = (path: string) => (path.startsWith('data/') && path.endsWith('.json') ? PREFIX + decodeURIComponent(path.slice(5, -5)) : null)

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}
function encodeBase64Utf8(text: string): string {
  let bin = ''
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b)
  return btoa(bin)
}

/** Git's blob id for some text, so we know a pushed file's sha without asking. */
async function blobSha(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`)
  const all = new Uint8Array(header.length + bytes.length)
  all.set(header)
  all.set(bytes, header.length)
  const hash = await crypto.subtle.digest('SHA-1', all)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

interface Remote {
  head: string | null
  tree: string | null
  files: Map<string, string>
}

async function remote(cfg: CloudConfig): Promise<Remote> {
  let head: string
  try {
    head = (await gh<{ object: { sha: string } }>(cfg, `/git/ref/heads/${encodeURIComponent(cfg.branch)}`)).object.sha
  } catch (e) {
    // 409: the repository has no commits yet; 404: no such branch yet.
    if (e instanceof GhError && (e.status === 409 || e.status === 404)) {
      await gh(cfg, '') // still fails loudly when the repository itself can't be reached
      return { head: null, tree: null, files: new Map() }
    }
    throw e
  }
  const tree = (await gh<{ tree: { sha: string } }>(cfg, `/git/commits/${head}`)).tree.sha
  const listing = await gh<{ tree: Array<{ path: string; type: string; sha: string }> }>(cfg, `/git/trees/${tree}?recursive=1`)
  const files = new Map<string, string>()
  for (const e of listing.tree) {
    const key = e.type === 'blob' ? keyOf(e.path) : null
    if (key && isSynced(key)) files.set(key, e.sha)
  }
  return { head, tree, files }
}

// --- pull / push ----------------------------------------------------------------

/** Downloads keys that changed elsewhere (keys with unsent local changes are kept). Returns the keys changed here. */
async function pull(cfg: CloudConfig, r: Remote, overwriteDirty = false): Promise<string[]> {
  const meta = readMeta()
  const changed: string[] = []
  for (const [key, sha] of r.files) {
    if (meta.shas[key] === sha && readRaw(physicalKey(key)) !== null) continue
    if (meta.dirty[key] && !overwriteDirty) continue
    const blob = await gh<{ content: string }>(cfg, `/git/blobs/${sha}`)
    const text = decodeBase64Utf8(blob.content)
    if (readRaw(physicalKey(key)) !== text) {
      writeRaw(physicalKey(key), text)
      changed.push(key)
    }
    meta.shas[key] = sha
    delete meta.dirty[key]
  }
  // Deleted on another device.
  for (const key of Object.keys(meta.shas)) {
    if (r.files.has(key) || meta.dirty[key]) continue
    delete meta.shas[key]
    if (readRaw(physicalKey(key)) !== null) {
      writeRaw(physicalKey(key), null)
      changed.push(key)
    }
  }
  meta.lastSync = Date.now()
  saveMeta(meta)
  // The app's usePersistentState hooks pick these up like a change from another tab.
  for (const key of changed) window.dispatchEvent(new StorageEvent('storage', { key: physicalKey(key) }))
  return changed
}

/** Uploads every unsent local change as one commit. */
async function push(cfg: CloudConfig) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const meta = readMeta()
    const keys = Object.keys(meta.dirty)
    if (!keys.length) return
    let r = await remote(cfg)
    if (!r.head) {
      // An empty repository has no branch to build on: create it with a first file.
      await gh(cfg, '/contents/README.md', {
        method: 'PUT',
        body: { message: 'Start YM Job Board data', content: encodeBase64Utf8('# YM Job Board data\n\nSynced by the YM Job Board app. Each file in data/ is one part of the board.\n'), branch: cfg.branch },
      })
      r = await remote(cfg)
    }
    // Take changes from other devices first, for keys not edited here.
    await pull(cfg, r)
    const snapshot = new Map(keys.map((k) => [k, readRaw(physicalKey(k))]))
    type TreeEntry = { path: string; mode: string; type: string; sha?: null; content?: string }
    const entries = keys.flatMap((k): TreeEntry[] => {
      const raw = snapshot.get(k)
      if (raw === null || raw === undefined) return r.files.has(k) ? [{ path: fileOf(k), mode: '100644', type: 'blob', sha: null }] : []
      return [{ path: fileOf(k), mode: '100644', type: 'blob', content: raw }]
    })
    const done = async () => {
      const m = readMeta()
      for (const k of keys) {
        const raw = snapshot.get(k)
        // Changed again while uploading: leave it for the next push.
        if (readRaw(physicalKey(k)) !== raw) continue
        delete m.dirty[k]
        if (raw === null || raw === undefined) delete m.shas[k]
        else m.shas[k] = await blobSha(raw)
      }
      m.lastSync = Date.now()
      saveMeta(m)
    }
    if (!entries.length) return done()
    const tree = await gh<{ sha: string }>(cfg, '/git/trees', { method: 'POST', body: { base_tree: r.tree, tree: entries } })
    const commit = await gh<{ sha: string }>(cfg, '/git/commits', {
      method: 'POST',
      body: { message: `Sync ${entries.length} item${entries.length === 1 ? '' : 's'} from YM Job Board`, tree: tree.sha, parents: [r.head] },
    })
    try {
      await gh(cfg, `/git/refs/heads/${encodeURIComponent(cfg.branch)}`, { method: 'PATCH', body: { sha: commit.sha, force: false } })
    } catch (e) {
      // Another device pushed in between: start over on top of its commit.
      if (e instanceof GhError && e.status === 422) continue
      throw e
    }
    return done()
  }
}

// --- scheduling ---------------------------------------------------------------------

let chain: Promise<unknown> = Promise.resolve()
/** Runs sync steps one at a time and reports the outcome. */
function run(step: (cfg: CloudConfig) => Promise<unknown>): Promise<void> {
  const next = chain.then(async () => {
    const cfg = readConfig()
    if (!cfg) return setStatus({ phase: 'off' })
    setStatus({ phase: 'syncing', lastSync: readMeta().lastSync })
    try {
      await step(cfg)
      setStatus({ phase: 'ok', lastSync: readMeta().lastSync })
    } catch (e) {
      const s = e instanceof GhError ? e.status : 0
      setStatus({ phase: 'error', lastSync: readMeta().lastSync, message: e instanceof Error ? e.message : String(e), auth: s === 401 || s === 403 || s === 404 })
    }
  })
  chain = next
  return next
}

/** Download changes, then upload anything unsent. */
export const syncNow = () => run(async (cfg) => {
  await pull(cfg, await remote(cfg))
  if (!READ_ONLY) await push(cfg)
})

let pushTimer = 0
const schedulePush = (ms: number) => {
  clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => void run(push), ms)
}

let started = false
/** Called once before the app renders: brings this device up to date (waits at most `waitMs`). */
export async function startCloud(waitMs = 5000) {
  if (started) return
  started = true
  writeListeners.add((key) => {
    if (READ_ONLY || !isSynced(key) || !readConfig()) return
    const meta = readMeta()
    meta.dirty[key] = true
    saveMeta(meta)
    schedulePush(2000)
  })
  const refresh = () => document.visibilityState === 'visible' && void syncNow()
  window.addEventListener('focus', refresh)
  window.setInterval(refresh, 60_000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !READ_ONLY && Object.keys(readMeta().dirty).length) void run(push)
  })
  if (!readConfig()) return
  await Promise.race([syncNow(), new Promise((r) => setTimeout(r, waitMs))])
}

/** Uploads unsent changes right away (before a reload, for example). */
export const flushCloud = () => (READ_ONLY || !readConfig() ? Promise.resolve() : run(push))

/**
 * Connects this device. If the repository already has data, it replaces this device's data
 * (a copy of the old local data is kept on this device); otherwise this device's data is uploaded.
 */
export async function connectCloud(input: { repo: string; token: string }): Promise<'downloaded' | 'uploaded'> {
  const cfg: CloudConfig = { repo: input.repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$|\/$/g, ''), token: input.token.trim(), branch: 'main' }
  const r = await remote(cfg) // throws when the repo or token is wrong
  writeRaw(CLOUD_CONFIG_KEY, JSON.stringify(cfg))
  const keys = localKeys()
  if (r.files.size) {
    if (!READ_ONLY) writeRaw(physicalKey(BACKUP_KEY), JSON.stringify(Object.fromEntries(keys.map((k) => [k, readRaw(physicalKey(k))]))))
    saveMeta({ shas: {}, dirty: {}, lastSync: 0 })
    await run((c) => pull(c, r, true))
    return 'downloaded'
  }
  saveMeta({ shas: {}, dirty: READ_ONLY ? {} : Object.fromEntries(keys.map((k) => [k, true as const])), lastSync: 0 })
  await run(push)
  return 'uploaded'
}

export function disconnectCloud() {
  writeRaw(CLOUD_CONFIG_KEY, null)
  writeRaw(physicalKey(META_KEY), null)
  setStatus({ phase: 'off' })
}

/** Error from the last step, for callers that need to know whether connecting worked. */
export const lastError = () => (status.phase === 'error' ? status.message : '')
