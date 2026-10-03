// Recording media in IndexedDB (never localStorage). One database per origin:
// the Career Workspace and the extension each have their own.
//   blobs    — the finished file of each recording, keyed by recording id
//   chunks   — MediaRecorder timeslices written while recording (temporary)
//   sessions — one row per recording in progress, so an interrupted one can be found again

const DB = 'ym-media'
const VERSION = 1

export interface ChunkSession {
  id: string
  mimeType: string
  startedAt: number
  /** Last chunk written; used to estimate the length of an interrupted recording. */
  lastChunkAt: number
  /** Recorded time excluding pauses, as of the last chunk. */
  activeMs: number
  bytes: number
  chunks: number
  /** Free-form owner data (interview id, purpose…), so recovery can re-attach it. */
  meta: Record<string, string>
}

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('indexeddb_unavailable'))
    const req = indexedDB.open(DB, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs')
      if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: ['rid', 'seq'] }).createIndex('rid', 'rid')
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbPromise = null
      reject(req.error ?? new Error('indexeddb_unavailable'))
    }
  })
  return dbPromise
}

function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode)
        const req = fn(tx.objectStore(store))
        tx.oncomplete = () => resolve(req ? req.result : (undefined as T))
        tx.onerror = () => reject(tx.error ?? new Error('indexeddb_error'))
        tx.onabort = () => reject(tx.error ?? new Error('indexeddb_aborted'))
      }),
  )
}

export const mediaStore = {
  putBlob: (id: string, blob: Blob) => run<IDBValidKey>('blobs', 'readwrite', (s) => s.put(blob, id)).then(() => undefined),
  getBlob: (id: string) => run<Blob | undefined>('blobs', 'readonly', (s) => s.get(id)),
  deleteBlob: (id: string) => run<undefined>('blobs', 'readwrite', (s) => s.delete(id)),
  blobIds: () => run<IDBValidKey[]>('blobs', 'readonly', (s) => s.getAllKeys()).then((k) => k.map(String)),

  putChunk: (rid: string, seq: number, blob: Blob) => run<IDBValidKey>('chunks', 'readwrite', (s) => s.put({ rid, seq, blob })).then(() => undefined),
  /** Chunks of one recording, in order. */
  chunks: (rid: string) => run<Array<{ rid: string; seq: number; blob: Blob }>>('chunks', 'readonly', (s) => s.index('rid').getAll(rid)).then((rows) => rows.sort((a, b) => a.seq - b.seq).map((r) => r.blob)),
  deleteChunks: (rid: string) =>
    run<undefined>('chunks', 'readwrite', (s) => {
      s.delete(IDBKeyRange.bound([rid, -Infinity], [rid, Infinity]))
    }),
  chunkRecordingIds: () => run<IDBValidKey[]>('chunks', 'readonly', (s) => s.getAllKeys()).then((keys) => [...new Set(keys.map((k) => String((k as [string, number])[0])))]),

  putSession: (s: ChunkSession) => run<IDBValidKey>('sessions', 'readwrite', (st) => st.put(s)).then(() => undefined),
  getSession: (id: string) => run<ChunkSession | undefined>('sessions', 'readonly', (s) => s.get(id)),
  sessions: () => run<ChunkSession[]>('sessions', 'readonly', (s) => s.getAll()),
  deleteSession: (id: string) => run<undefined>('sessions', 'readwrite', (s) => s.delete(id)),

  /** Join the chunks of a recording into one file (read back from disk, not held in memory while recording). */
  assemble: async (rid: string, mimeType: string) => new Blob(await mediaStore.chunks(rid), { type: mimeType }),

  /** Remove everything stored for a recording. */
  purge: async (id: string) => {
    await Promise.all([mediaStore.deleteBlob(id), mediaStore.deleteChunks(id), mediaStore.deleteSession(id)])
  },
  /** Delete the whole database (Clear All Data). */
  destroy: () =>
    new Promise<void>((resolve) => {
      dbPromise?.then((db) => db.close()).catch(() => {})
      dbPromise = null
      const req = indexedDB.deleteDatabase(DB)
      req.onsuccess = req.onerror = req.onblocked = () => resolve()
    }),
}

/** Free space as the browser reports it (an estimate; null when unavailable). */
export async function storageEstimate(): Promise<{ usage: number; quota: number; available: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.()
    if (!e || !e.quota) return null
    const usage = e.usage ?? 0
    return { usage, quota: e.quota, available: Math.max(0, e.quota - usage) }
  } catch {
    return null
  }
}

/** Bytes per minute at the recorder's bitrate (64 kbps Opus ≈ 0.5 MB/min), with headroom. */
export const BYTES_PER_MINUTE = 600_000
/** Warn below room for ~90 minutes; refuse to start below ~5 minutes. */
export const QUOTA_WARN_BYTES = 90 * BYTES_PER_MINUTE
export const QUOTA_MIN_BYTES = 5 * BYTES_PER_MINUTE
